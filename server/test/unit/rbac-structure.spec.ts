import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/*
  The shared scanner, not a local copy (2026-09-06). Every spec here
  carried the same one-line regex and it failed open: a route pattern in
  prose ("/seller" plus a star) reads as a comment opener and swallows
  every line to the next closer — `seller.controller.ts` was 54% visible
  to the RBAC scan. Kept in step with the client copy by
  `strip-comments-parity.spec.ts`.
*/
import { stripComments } from './strip-comments';

/**
 * Every admin and seller controller carries its role gate, structurally.
 *
 * **Why this exists:** `RolesGuard` fails *open* — a controller with no
 * `@Roles` metadata is allowed for any authenticated role
 * (`common/guards/roles.guard.ts`). Every controller under `src/admin`
 * and `src/seller` is gated today, but nothing except review stops the
 * next file from shipping without the decorator, at which point every
 * signed-in shopper can call it. That is a silent failure in exactly the
 * shape `vendor-privacy.spec.ts` exists for, so it gets the same
 * treatment: the build fails, naming the file.
 *
 * The two allowlisted files are deliberately public *by design* and
 * documented as such in their own doc comments — they live under
 * `src/admin` for cohesion (they read admin-owned tables), not because
 * they are admin surfaces.
 *
 * **The folder scan is only half the surface.** Three admin-privileged
 * routes do not live under `src/admin` at all, because they hang off a
 * controller most of whose routes belong to the signed-in customer:
 * `POST /orders/:id/refund`, `POST /wallet/adjust` and `GET /users/:id`.
 * Those carry a *method-level* `@Roles('admin')`, which neither this
 * spec's class-level scan nor `RolesGuard`'s fail-closed rule sees —
 * that rule keys on the `/api/v1/admin` path prefix, and these are
 * `/orders`, `/wallet` and `/users`. So the exact failure the guard was
 * written to stop (a new privileged route ships without its decorator and
 * every signed-in shopper can call it) was still open in the three files
 * the guard's own doc comment names, and two of them move money.
 *
 * `ADMIN_ROUTES_OUTSIDE_ADMIN` closes that. It is a registry rather than
 * a scan for the reason `RolesGuard` refuses to infer a role from a path:
 * nothing in a mixed controller distinguishes "admin route missing its
 * decorator" from "customer route that correctly has none", so the
 * intent has to be written down. Renaming or deleting a listed handler
 * fails the build here, which is the point — the registry cannot rot
 * quietly.
 */

const SRC_ROOT = join(__dirname, '..', '..', 'src');

/** Files under src/admin that are deliberately public — nothing else may join this list casually. */
const ADMIN_PUBLIC_ALLOWLIST = ['public-pincodes.controller.ts', 'public-settings.controller.ts'];

/**
 * `src/rider` controllers exempt from the plain `@Roles('rider')` class
 * check, each with its reason — same registry shape as
 * `ADMIN_PUBLIC_ALLOWLIST` above, and the same rule: a rename fails the
 * build here instead of silently widening it.
 *
 * `rider-enrolment.controller.ts` (R1, docs/RIDER-APP.md) is the one
 * entry. The brief's shape for that route is `@Roles('consumer',
 * 'rider')`, but `RolesGuard` throws its own generic 403 for any role
 * *outside* that list before the handler runs — which would make the
 * seller/admin 409 case in `RiderEnrolmentService.enrol` unreachable.
 * The controller therefore carries no `@Roles(...)` at all and the
 * service does the role check itself, so the file cannot pass this
 * scan's `@Roles('rider')` regex by design — see the controller's own
 * doc comment.
 */
const RIDER_ROLE_ALLOWLIST = ['rider-enrolment.controller.ts'];

/**
 * Admin-only routes that live outside `src/admin`, by file and handler.
 *
 * Adding a route here is a claim that it must never be reachable by a
 * `consumer` or `seller` token. Removing one is a claim that it may.
 */
const ADMIN_ROUTES_OUTSIDE_ADMIN: { file: string; handler: string; route: string }[] = [
  { file: 'orders/orders.controller.ts', handler: 'refund', route: 'POST /orders/:id/refund' },
  { file: 'wallet/wallet.controller.ts', handler: 'adjust', route: 'POST /wallet/adjust' },
  { file: 'users/users.controller.ts', handler: 'getUserById', route: 'GET /users/:id' },
];

function controllerFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...controllerFiles(full));
    else if (entry.endsWith('.controller.ts')) found.push(full);
  }
  return found;
}

function fileName(path: string): string {
  return path.split('/').pop() ?? path;
}


/**
 * Class-level means the decorator sits between `@Controller(...)` and the
 * `export class` line — a method-level `@Roles` on one route would leave
 * every other route in the file open, which is not the guarantee.
 */
function hasClassLevelScope(source: string): boolean {
  const code = stripComments(source);
  const classIndex = code.search(/export class \w+Controller/);
  if (classIndex === -1) return false;
  return /@RequireAdminScope\('\w+'\)/.test(code.slice(0, classIndex));
}

function hasClassLevelRoles(source: string, role: 'admin' | 'seller' | 'rider'): boolean {
  const code = stripComments(source);
  const classIndex = code.search(/export class \w+Controller/);
  if (classIndex === -1) return false;
  const header = code.slice(0, classIndex);
  return new RegExp(`@Roles\\('${role}'\\)`).test(header);
}

/**
 * The decorator block immediately above a method declaration.
 *
 * Walks back from the handler over contiguous decorator/blank lines and
 * stops at the previous method's closing brace, so a `@Roles('admin')`
 * belonging to a *different* handler higher in the file cannot be read as
 * covering this one — which is the whole failure mode being guarded.
 */
function decoratorsAbove(source: string, handler: string): string | null {
  const lines = stripComments(source).split('\n');
  const index = lines.findIndex((line) => new RegExp(`^\\s{2}(?:async\\s+)?${handler}\\s*\\(`).test(line));
  if (index === -1) return null;

  const block: string[] = [];
  for (let i = index - 1; i >= 0; i -= 1) {
    const line = lines[i].trim();
    if (line === '') continue;
    if (!line.startsWith('@')) break;
    block.push(line);
  }
  return block.join('\n');
}

describe('rbac structure — every portal controller is role-gated at the class', () => {
  const adminControllers = controllerFiles(join(SRC_ROOT, 'admin'));
  const sellerControllers = controllerFiles(join(SRC_ROOT, 'seller'));

  it('scans a real controller population (the layout has not moved under this spec)', () => {
    expect(adminControllers.length).toBeGreaterThan(8);
    expect(sellerControllers.length).toBeGreaterThan(8);
  });

  it("every src/admin controller declares @Roles('admin') on the class", () => {
    const offenders = adminControllers
      .filter((path) => !ADMIN_PUBLIC_ALLOWLIST.includes(fileName(path)))
      .filter((path) => !hasClassLevelRoles(readFileSync(path, 'utf8'), 'admin'))
      .map(fileName);
    expect(offenders).toEqual([]);
  });

  it("every src/seller controller declares @Roles('seller') on the class", () => {
    const offenders = sellerControllers
      .filter((path) => !hasClassLevelRoles(readFileSync(path, 'utf8'), 'seller'))
      .map(fileName);
    expect(offenders).toEqual([]);
  });

  /**
   * M47 — sub-admins. A missing `@RequireAdminScope` is refused at
   * runtime by `AdminScopeGuard`'s fail-closed path rule, which is the
   * real protection; this makes it fail at build time instead, where it
   * is a one-line fix rather than a 403 somebody hits in production.
   */
  it('every src/admin controller declares @RequireAdminScope on the class', () => {
    const offenders = adminControllers
      .filter((path) => !ADMIN_PUBLIC_ALLOWLIST.includes(fileName(path)))
      .filter((path) => !hasClassLevelScope(readFileSync(path, 'utf8')))
      .map(fileName);
    expect(offenders).toEqual([]);
  });

  it('the admin public allowlist names real files — a rename must be reconciled here', () => {
    const names = adminControllers.map(fileName);
    for (const allowed of ADMIN_PUBLIC_ALLOWLIST) {
      expect(names).toContain(allowed);
    }
  });

  it('the allowlisted public controllers are actually @Public, not merely ungated', () => {
    for (const allowed of ADMIN_PUBLIC_ALLOWLIST) {
      const path = adminControllers.find((p) => fileName(p) === allowed);
      expect(path).toBeDefined();
      expect(readFileSync(path!, 'utf8')).toMatch(/@Public\(\)/);
    }
  });
});

describe('rbac structure — every rider controller is role-gated at the class', () => {
  const riderControllers = controllerFiles(join(SRC_ROOT, 'rider'));

  it('scans a real controller population (the layout has not moved under this spec)', () => {
    expect(riderControllers.length).toBeGreaterThan(1);
  });

  it("every src/rider controller except the enrolment door declares @Roles('rider') on the class", () => {
    const offenders = riderControllers
      .filter((path) => !RIDER_ROLE_ALLOWLIST.includes(fileName(path)))
      .filter((path) => !hasClassLevelRoles(readFileSync(path, 'utf8'), 'rider'))
      .map(fileName);
    expect(offenders).toEqual([]);
  });

  it('the rider role allowlist names a real file — a rename must be reconciled here', () => {
    const names = riderControllers.map(fileName);
    for (const allowed of RIDER_ROLE_ALLOWLIST) {
      expect(names).toContain(allowed);
    }
  });

  it('the allowlisted enrolment controller really carries no class-level @Roles — otherwise the allowlist entry is stale', () => {
    const path = riderControllers.find((p) => fileName(p) === 'rider-enrolment.controller.ts');
    expect(path).toBeDefined();
    expect(hasClassLevelRoles(readFileSync(path!, 'utf8'), 'rider')).toBe(false);
  });
});

describe('rbac structure — admin routes that live outside src/admin', () => {
  /**
   * M47. `AdminScopeGuard` covers these through the *role* rule rather
   * than the path rule (they are not under `/api/v1/admin`), so a missing
   * scope decorator here is refused at runtime too — but two of the three
   * move money, and "refused at runtime" means an operator discovers it.
   */
  it.each(ADMIN_ROUTES_OUTSIDE_ADMIN)(
    '$route also declares an admin scope',
    ({ file, handler }) => {
      const block = decoratorsAbove(readFileSync(join(SRC_ROOT, file), 'utf8'), handler);
      expect(block).not.toBeNull();
      expect(block).toMatch(/@RequireAdminScope\('\w+'\)/);
    },
  );

  it.each(ADMIN_ROUTES_OUTSIDE_ADMIN)(
    "$route carries a method-level @Roles('admin')",
    ({ file, handler }) => {
      const source = readFileSync(join(SRC_ROOT, file), 'utf8');
      const decorators = decoratorsAbove(source, handler);

      // A null here means the handler is gone or renamed. That is a
      // registry update somebody has to make deliberately, not a pass.
      expect(decorators).not.toBeNull();
      expect(decorators).toMatch(/@Roles\('admin'\)/);
    },
  );

  it('the controllers holding them are NOT class-gated — otherwise this spec proves nothing', () => {
    // If one of these ever grew a class-level @Roles('admin'), its
    // customer routes would 403 for the customers they belong to. The
    // method-level decorator is load-bearing precisely because the class
    // must stay open.
    for (const { file } of ADMIN_ROUTES_OUTSIDE_ADMIN) {
      const source = readFileSync(join(SRC_ROOT, file), 'utf8');
      expect(hasClassLevelRoles(source, 'admin')).toBe(false);
    }
  });
});

/**
 * R4 (docs/RIDER-APP.md §10) — the safety, legal and compliance routes.
 *
 * The folder scans above already fail the build on any *new* controller
 * that lacks its class-level gate. What they cannot see is a route that
 * disappears, moves to the wrong controller, or grows a narrower gate — and
 * for these routes each of those is a real harm: an SOS route that quietly
 * gained a status check answers "you are not approved yet" to a rider in
 * trouble, and a gig-registry export under the wrong scope hands people's
 * dates of birth to whoever holds it. So they are named here, the way
 * `ADMIN_ROUTES_OUTSIDE_ADMIN` names its three.
 */
const R4_RIDER_ROUTES: { file: string; handler: string; route: string }[] = [
  { file: 'rider/rider-legal.controller.ts', handler: 'legal', route: 'GET /rider/legal' },
  { file: 'rider/rider-sos.controller.ts', handler: 'raise', route: 'POST /rider/sos' },
  { file: 'rider/rider-account.controller.ts', handler: 'requestDeletion', route: 'POST /rider/me/deletion-request' },
  { file: 'rider/rider-account.controller.ts', handler: 'cancelDeletion', route: 'POST /rider/me/deletion-request/cancel' },
  { file: 'rider/rider-account.controller.ts', handler: 'export', route: 'GET /rider/me/export' },
];

/**
 * R6a — a rider's push registrations. `RiderDeviceController` is a new controller under
 * `src/rider`, so the folder scan above already fails the build if it loses its class-level
 * `@Roles('rider')`. What that scan cannot see is a route that moves, is renamed, grows a
 * narrower gate, or gains a status check — and for these two each is a real harm: a device
 * route that answered "you are not approved yet" would make the app's first-run registration
 * a loud failure for somebody who has done nothing wrong, and registering before approval is
 * deliberately harmless (dispatch eligibility, not this route, decides who is sent anything).
 */
const R6_RIDER_ROUTES: { file: string; handler: string; route: string; verb: 'Put' | 'Post'; path: string }[] = [
  { file: 'rider/rider-device.controller.ts', handler: 'register', route: 'PUT /rider/me/device', verb: 'Put', path: 'device' },
  { file: 'rider/rider-device.controller.ts', handler: 'unregister', route: 'POST /rider/me/device/unregister', verb: 'Post', path: 'device/unregister' },
];

const R4_ADMIN_CLASS_SCOPES: { file: string; scope: string; route: string }[] = [
  { file: 'admin/riders/sos.controller.ts', scope: 'riders', route: '/admin/sos' },
  { file: 'admin/riders/gig-registry.controller.ts', scope: 'riders', route: '/admin/riders/export/gig-registry' },
  // Money stays under `finance`, so a `riders`-only sub-admin can act on an
  // emergency and still cannot verify a deposit or pay a payout.
  { file: 'admin/riders/deposits.controller.ts', scope: 'finance', route: '/admin/rider-deposits' },
  { file: 'admin/riders/payouts.controller.ts', scope: 'finance', route: '/admin/rider-payouts' },
];

function classScopeOf(source: string): string | null {
  const code = stripComments(source);
  const classIndex = code.search(/export class \w+Controller/);
  if (classIndex === -1) return null;
  return /@RequireAdminScope\('(\w+)'\)/.exec(code.slice(0, classIndex))?.[1] ?? null;
}

describe('rbac structure — R4 rider routes are role-gated, and gated only by role', () => {
  it.each(R4_RIDER_ROUTES)("$route lives in a controller with @Roles('rider') on the class", ({ file }) => {
    expect(hasClassLevelRoles(readFileSync(join(SRC_ROOT, file), 'utf8'), 'rider')).toBe(true);
  });

  it.each(R4_RIDER_ROUTES)('$route still exists under its registered handler name', ({ file, handler }) => {
    // A null here means the handler moved or was renamed. That is a
    // registry update somebody makes deliberately, not a pass.
    expect(decoratorsAbove(readFileSync(join(SRC_ROOT, file), 'utf8'), handler)).not.toBeNull();
  });

  it.each(R4_RIDER_ROUTES)('$route carries no method-level role or scope override', ({ file, handler }) => {
    const block = decoratorsAbove(readFileSync(join(SRC_ROOT, file), 'utf8'), handler) ?? '';
    expect(block).not.toMatch(/@Roles\(/);
    expect(block).not.toMatch(/@RequireAdminScope\(/);
  });

  it('the SOS controller never checks a rider’s status — a safety route must not answer "you are not approved yet"', () => {
    const code = stripComments(readFileSync(join(SRC_ROOT, 'rider/rider-sos.controller.ts'), 'utf8'));
    const service = stripComments(readFileSync(join(SRC_ROOT, 'rider/rider-sos.service.ts'), 'utf8'));
    for (const source of [code, service]) {
      expect(source).not.toMatch(/\.status\s*[!=]==?\s*['"]approved['"]/);
      expect(source).not.toMatch(/ConflictException\(\s*['"`]Only an approved rider/);
    }
  });
});

describe('rbac structure — R6a rider device routes are role-gated, and gated only by role', () => {
  it.each(R6_RIDER_ROUTES)("$route lives in a controller with @Roles('rider') on the class", ({ file }) => {
    expect(hasClassLevelRoles(readFileSync(join(SRC_ROOT, file), 'utf8'), 'rider')).toBe(true);
  });

  it.each(R6_RIDER_ROUTES)('$route still exists under its registered handler name, verb and path', ({ file, handler, verb, path }) => {
    const block = decoratorsAbove(readFileSync(join(SRC_ROOT, file), 'utf8'), handler);
    expect(block).not.toBeNull();
    expect(block).toContain(`@${verb}('${path}')`);
  });

  it.each(R6_RIDER_ROUTES)('$route carries no method-level role or scope override', ({ file, handler }) => {
    const block = decoratorsAbove(readFileSync(join(SRC_ROOT, file), 'utf8'), handler) ?? '';
    expect(block).not.toMatch(/@Roles\(/);
    expect(block).not.toMatch(/@RequireAdminScope\(/);
  });

  it.each(R6_RIDER_ROUTES)('$route carries the per-rider limit (on top of the per-IP one)', ({ file, handler }) => {
    const block = decoratorsAbove(readFileSync(join(SRC_ROOT, file), 'utf8'), handler) ?? '';
    expect(block).toMatch(/@UserThrottle\(/);
    // A bare @Throttle would replace the per-IP bucket with one keyed on something unverified.
    expect(block).not.toMatch(/@Throttle\(/);
  });

  it('neither the controller nor the service checks a rider’s status — registering before approval is harmless, and the first-run call must not fail', () => {
    for (const file of ['rider/rider-device.controller.ts', 'rider/rider-device.service.ts']) {
      const code = stripComments(readFileSync(join(SRC_ROOT, file), 'utf8'));
      expect(code).not.toMatch(/\.status\s*[!=]==?\s*['"]/);
      expect(code).not.toMatch(/\bRiderStatus\b/);
      expect(code).not.toMatch(/ConflictException\(\s*['"`]Only an approved rider/);
    }
  });
});

describe('rbac structure — R4 admin routes carry the right section', () => {
  it.each(R4_ADMIN_CLASS_SCOPES)("$route is @RequireAdminScope('$scope') on the class", ({ file, scope }) => {
    expect(classScopeOf(readFileSync(join(SRC_ROOT, file), 'utf8'))).toBe(scope);
    expect(hasClassLevelRoles(readFileSync(join(SRC_ROOT, file), 'utf8'), 'admin')).toBe(true);
  });

  it("deactivate and gov-registered inherit the riders scope — neither overrides it at the method", () => {
    const source = readFileSync(join(SRC_ROOT, 'admin/riders/riders.controller.ts'), 'utf8');
    expect(classScopeOf(source)).toBe('riders');
    for (const handler of ['deactivate', 'govRegistered']) {
      const block = decoratorsAbove(source, handler);
      expect(block).not.toBeNull();
      expect(block).not.toMatch(/@RequireAdminScope\(/);
    }
  });

  it('the gig-registry controller is declared before the controller that owns GET /admin/riders/:id', () => {
    const module = stripComments(readFileSync(join(SRC_ROOT, 'admin/admin.module.ts'), 'utf8'));
    const controllers = module.slice(module.indexOf('controllers: ['));
    expect(controllers.indexOf('AdminGigRegistryController')).toBeGreaterThan(-1);
    expect(controllers.indexOf('AdminRidersController')).toBeGreaterThan(-1);
    expect(controllers.indexOf('AdminGigRegistryController')).toBeLessThan(controllers.indexOf('AdminRidersController'));
  });
});

/**
 * R7 (docs/RIDER-APP.md §3a) — the zone-cell routes hang off the existing zones
 * controller, so its class-level gates already cover them. What the folder scans
 * cannot see is order and override: `GET /admin/riders/zones/grid` and `/coverage`
 * must be declared before the parameterised routes, and the zones controller before
 * the one that owns `GET /admin/riders/:id`, or "zones" is read as a rider id. And a
 * cell write must not grow a narrower or a wider gate than the section it belongs to.
 */
describe('rbac structure — R7 zone-cell routes', () => {
  const ZONES = 'admin/riders/zones.controller.ts';
  const R7_HANDLERS = ['grid', 'coverage', 'setCells'];

  it("the zones controller is @Roles('admin') + @RequireAdminScope('riders') on the class", () => {
    const source = readFileSync(join(SRC_ROOT, ZONES), 'utf8');
    expect(hasClassLevelRoles(source, 'admin')).toBe(true);
    expect(classScopeOf(source)).toBe('riders');
  });

  it.each(R7_HANDLERS)('%s still exists and carries no method-level role or scope override', (handler) => {
    const block = decoratorsAbove(readFileSync(join(SRC_ROOT, ZONES), 'utf8'), handler);
    expect(block).not.toBeNull();
    expect(block).not.toMatch(/@Roles\(/);
    expect(block).not.toMatch(/@RequireAdminScope\(/);
  });

  it('the static GET routes are declared before every :id route in the controller', () => {
    const code = stripComments(readFileSync(join(SRC_ROOT, ZONES), 'utf8'));
    const firstParam = code.search(/@(?:Get|Patch|Put|Post|Delete)\('[^']*:id/);
    expect(firstParam).toBeGreaterThan(-1);
    for (const route of ["@Get('grid')", "@Get('coverage')"]) {
      const at = code.indexOf(route);
      expect(at).toBeGreaterThan(-1);
      expect(at).toBeLessThan(firstParam);
    }
  });

  it('the cell write is a PUT to :id/cells — a full replacement, not a PATCH that could be read as a merge', () => {
    const code = stripComments(readFileSync(join(SRC_ROOT, ZONES), 'utf8'));
    expect(code).toMatch(/@Put\(':id\/cells'\)/);
    expect(code).not.toMatch(/@Patch\(':id\/cells'\)/);
  });

  it('the zones controller is declared before the controller that owns GET /admin/riders/:id', () => {
    const module = stripComments(readFileSync(join(SRC_ROOT, 'admin/admin.module.ts'), 'utf8'));
    const controllers = module.slice(module.indexOf('controllers: ['));
    expect(controllers.indexOf('AdminRiderZonesController')).toBeGreaterThan(-1);
    expect(controllers.indexOf('AdminRiderZonesController')).toBeLessThan(controllers.indexOf('AdminRidersController'));
  });
});
