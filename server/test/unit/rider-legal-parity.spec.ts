/**
 * **The version of a rider's legal documents is stated in two packages and
 * they must say the same thing.**
 *
 * `server/src/rider/legal-versions.ts` is what `POST /rider/me/consents`
 * validates an acceptance against and what `GET /rider/legal` tells the
 * app; `client/lib/rider-legal/versions.ts` is what the public pages
 * (`/rider/terms`, `/rider/privacy`) print as "Version X, effective Y".
 * `client/` and `server/` are separate npm packages with no shared build,
 * so each holds its own copy — the same arrangement as `geo.ts`, and the
 * same hazard: change the wording, bump one file, and nothing fails. A
 * rider then reads version N on the page and the server records version
 * N+1 (or, worse, records N for text that has since changed), and "which
 * wording did this person agree to" stops being answerable — which is the
 * only reason the version string exists.
 *
 * Read as **text**, comments stripped by the shared helper, never
 * imported (importing across the package boundary needs a build and an
 * alias for a job a regex does honestly). Comments are stripped first
 * because the client file documents its own line shape inside a comment —
 * `export const NAME = "value";` — and a scan that counts a comment as code
 * would happily "find" a constant called NAME.
 *
 * Also pinned here: the rider app carries **no** version literal of its
 * own. It used to ship a `draft-2026-09-14` placeholder and post it as a
 * consent, which is a record of agreement to a document nobody showed the
 * rider; it now reads both versions from `GET /rider/legal`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { stripComments } from './strip-comments';

const REPO = join(__dirname, '..', '..', '..');
const SERVER_FILE = join(REPO, 'server', 'src', 'rider', 'legal-versions.ts');
const CLIENT_FILE = join(REPO, 'client', 'lib', 'rider-legal', 'versions.ts');

const CONSTANTS = [
  'RIDER_AGREEMENT_VERSION',
  'RIDER_PRIVACY_VERSION',
  'RIDER_LEGAL_EFFECTIVE_DATE',
] as const;
type ConstantName = (typeof CONSTANTS)[number];

/**
 * `export const NAME = 'value';` (either quote), one per name, read from
 * comment-free source. `null` when the name is not declared in the exact
 * shape the client file promises; a duplicate declaration is an error
 * rather than "first one wins", because two answers is the failure this
 * spec exists to prevent.
 */
export function extractConstant(source: string, name: string): string | null {
  const code = stripComments(source);
  const pattern = new RegExp(`export\\s+const\\s+${name}\\s*=\\s*(['"])([^'"\\r\\n]*)\\1\\s*;`, 'g');
  const found = [...code.matchAll(pattern)].map((m) => m[2]);
  if (found.length > 1) {
    throw new Error(`${name} is declared ${found.length} times; there must be exactly one.`);
  }
  return found[0] ?? null;
}

function read(file: string): string {
  return readFileSync(file, 'utf8');
}

function readAll(source: string): Record<ConstantName, string | null> {
  return Object.fromEntries(CONSTANTS.map((name) => [name, extractConstant(source, name)])) as Record<
    ConstantName,
    string | null
  >;
}

describe('rider legal versions: server and client', () => {
  const server = readAll(read(SERVER_FILE));
  const client = readAll(read(CLIENT_FILE));

  it.each(CONSTANTS)('%s is declared, as a literal, in both files', (name) => {
    // An unparsable declaration is a failure, not a skip: the day somebody
    // wraps the line or adds `as const`, this spec must say so rather than
    // compare two nulls and pass.
    expect(server[name]).not.toBeNull();
    expect(client[name]).not.toBeNull();
  });

  it.each(CONSTANTS)('%s is the same string in both files', (name) => {
    expect(client[name]).toBe(server[name]);
  });

  it('both versions have the shape YYYY-MM-DD.N and the date is YYYY-MM-DD', () => {
    // The documented format is "the date it took effect, then a counter for
    // a second change on the same day". A free-text version ("v2", "final")
    // sorts wrong and cannot be told from a draft.
    expect(server.RIDER_AGREEMENT_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    expect(server.RIDER_PRIVACY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
    expect(server.RIDER_LEGAL_EFFECTIVE_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('an extraction never reads a constant out of a comment', () => {
    const source = [
      '/**',
      ' * Shape: `export const RIDER_AGREEMENT_VERSION = "comment-value";`',
      ' */',
      '// export const RIDER_PRIVACY_VERSION = "line-comment-value";',
      "export const RIDER_AGREEMENT_VERSION = '2000-01-01.1';",
    ].join('\n');
    expect(extractConstant(source, 'RIDER_AGREEMENT_VERSION')).toBe('2000-01-01.1');
    expect(extractConstant(source, 'RIDER_PRIVACY_VERSION')).toBeNull();
  });

  it('an extraction reads either quote style', () => {
    expect(extractConstant("export const X = 'a';", 'X')).toBe('a');
    expect(extractConstant('export const X = "b";', 'X')).toBe('b');
  });

  it('an extraction refuses a constant declared twice instead of picking one', () => {
    const twice = "export const X = 'a';\nexport const X = 'b';";
    expect(() => extractConstant(twice, 'X')).toThrow(/declared 2 times/);
  });

  it('an extraction does not accept a wrapped or asserted declaration as a literal', () => {
    // `as const` and a computed value are legitimate TypeScript and are
    // exactly what makes the parity check read nothing; the spec must
    // notice rather than silently compare against null.
    expect(extractConstant("export const X = 'a' as const;", 'X')).toBeNull();
    expect(extractConstant('export const X = `a`;', 'X')).toBeNull();
  });
});

/**
 * Every `.ts`/`.tsx` under a directory, skipping dependency folders. The
 * rider app's tests are outside these roots on purpose: a test may name a
 * version to prove something about it.
 */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
  }
  return out;
}

describe('the rider app has no legal-version constant of its own', () => {
  const roots = [join(REPO, 'rider', 'src'), join(REPO, 'rider', 'app')];
  const files = roots.flatMap(sourceFiles);

  it('found the rider app source (a moved directory must not turn this into a pass)', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it('carries neither a version-shaped string nor a "draft-" placeholder in code', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const code = stripComments(read(file));
      // A quoted YYYY-MM-DD.N, or the pre-R4 `draft-2026-…` form.
      if (/['"`]\d{4}-\d{2}-\d{2}\.\d+['"`]/.test(code) || /['"`]draft-\d{4}/.test(code)) {
        offenders.push(file.slice(REPO.length + 1));
      }
    }
    expect(offenders).toEqual([]);
  });
});
