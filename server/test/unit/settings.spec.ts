import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AdminScope } from '@prisma/client';
import { AdminSettingsService, DEFAULT_SETTINGS } from '../../src/admin/settings.service';
import { AdminAuditLogService } from '../../src/admin/audit-log.service';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * Platform settings are two numbers, and both are the kind of number that
 * is wrong quietly. A commission typed as 120 would model a take rate that
 * pays a HomeKrafter to sell nothing; a settings table with no rows must
 * behave exactly like the hardcoded constants it replaced, or an untouched
 * deploy changes behaviour on its own.
 *
 * The audit assertion matters as much as the validation: "who dropped the
 * commission to 2%" is the question that actually gets asked, and the
 * answer has to survive the next person changing it back.
 */

/**
 * `scopes` are the admin sections the *caller* holds. Reaching `update` at all
 * already means `settings` (the controller's guard); the rest matter only to
 * the two rider keys that need a second section.
 */
function serviceWith(rows: { key: string; value: string }[], scopes: AdminScope[] = ['settings']) {
  const upsert = jest.fn().mockImplementation((args) => args);
  const log = jest.fn().mockResolvedValue(undefined);
  const findUser = jest.fn().mockResolvedValue({ adminScopes: scopes });
  const prisma = {
    platformSetting: { findMany: jest.fn().mockResolvedValue(rows), upsert },
    user: { findUnique: findUser },
    $transaction: jest.fn().mockResolvedValue([]),
  } as unknown as PrismaService;
  const service = new AdminSettingsService(prisma, { log } as unknown as AdminAuditLogService);
  return { service, prisma, upsert, log, findUser };
}

describe('get', () => {
  it('falls back to the defaults when nothing has ever been written', async () => {
    // An empty table has to behave identically to the constants this
    // replaced — otherwise adding the settings screen changed the platform.
    const { service } = serviceWith([]);
    expect(await service.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('reads stored values back as numbers, not strings', async () => {
    // They are stored as text in a key/value table; a string leaking into
    // the commission line would concatenate rather than multiply.
    const { service } = serviceWith([
      { key: 'commissionPct', value: '12.5' },
      { key: 'defaultDeliveryRadiusKm', value: '8' },
    ]);
    const settings = await service.get();
    expect(settings.commissionPct).toBe(12.5);
    expect(settings.defaultDeliveryRadiusKm).toBe(8);
    expect(typeof settings.commissionPct).toBe('number');
  });

  it('falls back rather than propagating a corrupt row', async () => {
    // A hand-edited row shouldn't produce `NaN` in every downstream
    // calculation, silently.
    const { service } = serviceWith([{ key: 'commissionPct', value: 'twelve' }]);
    expect((await service.get()).commissionPct).toBe(DEFAULT_SETTINGS.commissionPct);
  });

  it('ignores an unknown key rather than surfacing it', async () => {
    // Every key returned here is read by something. A stale row from a
    // removed setting must not reappear in the API.
    //
    // `hamperBuilderEnabled` is the real example, not a hypothetical: it
    // was removed in M18 with the hamper builder it gated, and every
    // production database that ever had it flipped still holds the row.
    // Nothing drops those rows, so this is what stops them coming back as
    // dead config an admin might act on.
    const { service } = serviceWith([
      { key: 'removedLongAgo', value: 'true' },
      { key: 'hamperBuilderEnabled', value: 'true' },
    ]);
    expect(Object.keys(await service.get()).sort()).toEqual([
      'commissionEnabled',
      'commissionGstPct',
      'commissionPct',
      'defaultDeliveryRadiusKm',
      'deliveryFee',
      'expressDeliveryFee',
      'foodOrdersOpen',
      'freeDeliveryThreshold',
      'giftWrapFee',
      'homeContent',
      'makerOfTheWeek',
      'menuLockTime',
      'rider.companyUpiId',
      'rider.emergencyPhone',
      'rider.supportPhone',
      'servicedPincodePrefixes',
    ]);
  });
});

/**
 * The launch gate (M36). Supply is national; delivery is not. This
 * setting is the seam, and every case here is a way the seam could
 * quietly move to the wrong side.
 */
describe('servicedPincodePrefixes', () => {
  it('defaults to the tricity when nothing is stored', async () => {
    const { service } = serviceWith([]);
    expect(await service.getServicedPincodePrefixes()).toEqual([
      '160',
      '1401',
      '1403',
      '1341',
      '1346',
    ]);
  });

  it('fails OPEN on an empty value, so a misconfiguration shows the catalogue', async () => {
    // The direction matters more than the parsing. A blank setting that
    // read as "we service nowhere" would empty every buyer's catalogue,
    // and it would look like low traffic rather than an outage — nobody
    // would find it. Same reasoning as CLAUDE.md's "location is never a
    // gate".
    const { service } = serviceWith([{ key: 'servicedPincodePrefixes', value: '' }]);
    expect(await service.getServicedPincodePrefixes()).toEqual([]);
  });

  it('tolerates spacing and drops anything that is not a prefix', async () => {
    const { service } = serviceWith([
      { key: 'servicedPincodePrefixes', value: ' 160 , 302 ,, abc, 12345678 ' },
    ]);
    expect(await service.getServicedPincodePrefixes()).toEqual(['160', '302']);
  });

  it('refuses a malformed prefix on the way IN, where it can still be reported', async () => {
    // The parser above silently drops junk, which is right for reading a
    // row that is already stored and wrong for accepting one. An admin
    // who typos a prefix while opening Jaipur must be told, or the city
    // simply never opens and looks like nobody there is ordering.
    const { service, prisma } = serviceWith([]);
    await expect(
      service.update('admin-1', { servicedPincodePrefixes: '160, jaipur' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('accepts and normalises a valid list', async () => {
    const { service, prisma } = serviceWith([]);
    await service.update('admin-1', { servicedPincodePrefixes: ' 160 , 302 ' });
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.platformSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ key: 'servicedPincodePrefixes', value: '160,302' }),
      }),
    );
  });
});

describe('update — validation', () => {
  it.each([-1, 101, 1000])('rejects a commission of %i percent', async (commissionPct) => {
    // Over 100% pays a HomeKrafter to sell nothing; negative is a rebate.
    // Neither is a setting, both are typos.
    const { service, prisma } = serviceWith([]);
    await expect(service.update('admin-1', { commissionPct })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('accepts the boundaries', async () => {
    const { service } = serviceWith([]);
    await expect(service.update('admin-1', { commissionPct: 0 })).resolves.toBeDefined();
    await expect(service.update('admin-1', { commissionPct: 100 })).resolves.toBeDefined();
  });

  it.each([0, 0.5, 101])('rejects a delivery radius of %s km', async (defaultDeliveryRadiusKm) => {
    const { service } = serviceWith([]);
    await expect(
      service.update('admin-1', { defaultDeliveryRadiusKm }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('validates before writing anything, so a bad pair is all-or-nothing', async () => {
    const { service, prisma } = serviceWith([]);
    await expect(
      service.update('admin-1', { commissionPct: 12, defaultDeliveryRadiusKm: 500 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('update — writing and auditing', () => {
  it('writes only the keys it was given', async () => {
    // A partial update must not reset the other setting to its default.
    const { service, upsert } = serviceWith([]);
    await service.update('admin-1', { commissionPct: 12 });
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][0].where).toEqual({ key: 'commissionPct' });
  });

  it('records who changed it on the row itself', async () => {
    const { service, upsert } = serviceWith([]);
    await service.update('admin-7', { commissionPct: 12 });
    expect(upsert.mock.calls[0][0].create.updatedBy).toBe('admin-7');
    expect(upsert.mock.calls[0][0].update.updatedBy).toBe('admin-7');
  });

  it('audits with both the before and after state', async () => {
    const { service, log } = serviceWith([{ key: 'commissionPct', value: '10' }]);
    await service.update('admin-1', { commissionPct: 2 });

    expect(log).toHaveBeenCalledTimes(1);
    const entry = log.mock.calls[0][0];
    expect(entry.actorId).toBe('admin-1');
    expect(entry.action).toBe('platform_settings.update');
    expect(entry.targetType).toBe('PlatformSetting');
    // Before is what makes the log answer the question. An after-only
    // entry says a change happened, not what was undone.
    expect(entry.metadata.before.commissionPct).toBe(10);
    expect(entry.metadata).toHaveProperty('after');
  });

  it('does nothing at all for an empty patch', async () => {
    // Not a write, and not an audit entry — an audit log full of no-ops is
    // an audit log nobody reads.
    const { service, prisma, log } = serviceWith([]);
    const result = await service.update('admin-1', {});
    expect(result).toEqual(DEFAULT_SETTINGS);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});

describe('foodOrdersOpen (food "coming soon", 2026-09-15)', () => {
  it('is open when nothing has been written, so an untouched deploy keeps selling food', async () => {
    const { service } = serviceWith([]);
    expect((await service.get()).foodOrdersOpen).toBe(true);
  });

  it('closes only on an explicit "false"', async () => {
    expect((await serviceWith([{ key: 'foodOrdersOpen', value: 'false' }]).service.get()).foodOrdersOpen).toBe(false);
    expect((await serviceWith([{ key: 'foodOrdersOpen', value: 'true' }]).service.get()).foodOrdersOpen).toBe(true);
    // A hand-edited typo is not a decision to stop selling food.
    expect((await serviceWith([{ key: 'foodOrdersOpen', value: 'nope' }]).service.get()).foodOrdersOpen).toBe(true);
  });

  it('is public, and the commission rate is not', async () => {
    const { service } = serviceWith([
      { key: 'foodOrdersOpen', value: 'false' },
      { key: 'commissionPct', value: '20' },
    ]);
    expect(await service.getPublic()).toEqual({
      foodOrdersOpen: false,
      deliveryFee: 0,
      freeDeliveryThreshold: 999,
      expressDeliveryFee: 0,
      giftWrapFee: 40,
      homeContent: {},
      makerOfTheWeek: null,
    });
  });
});

/**
 * The rider contact settings (R4 round 2). Until now nothing in the product
 * wrote the rows `RiderSettingsService` reads, so a support number could only
 * be set with a database session — and what an admin types here is what a
 * rider's phone will dial in an emergency or pay a deposit to.
 */
describe('rider.* contact settings', () => {
  it('are blank when nothing has been written — "not set", which the rider app handles', async () => {
    const { service } = serviceWith([]);
    const settings = await service.get();
    expect(settings['rider.supportPhone']).toBe('');
    expect(settings['rider.emergencyPhone']).toBe('');
    expect(settings['rider.companyUpiId']).toBe('');
  });

  it('read back trimmed, from the very rows RiderSettingsService reads', async () => {
    const { service } = serviceWith([
      { key: 'rider.supportPhone', value: ' +911800123456 ' },
      { key: 'rider.companyUpiId', value: 'hk@ybl' },
    ]);
    const settings = await service.get();
    expect(settings['rider.supportPhone']).toBe('+911800123456');
    expect(settings['rider.companyUpiId']).toBe('hk@ybl');
    expect(settings['rider.emergencyPhone']).toBe('');
  });

  it('are written under their own key, normalised, and audited with before and after', async () => {
    const { service, upsert, log } = serviceWith([{ key: 'rider.supportPhone', value: '+911800000000' }], ['settings', 'finance']);

    await service.update('admin-1', { 'rider.supportPhone': '+91 1800-123-456', 'rider.companyUpiId': ' hk@ybl ' });

    const written = Object.fromEntries(upsert.mock.calls.map((call) => [call[0].where.key, call[0].update.value]));
    expect(written).toEqual({ 'rider.supportPhone': '+911800123456', 'rider.companyUpiId': 'hk@ybl' });

    const entry = log.mock.calls[0][0];
    expect(entry.action).toBe('platform_settings.update');
    expect(entry.metadata.before['rider.supportPhone']).toBe('+911800000000');
  });

  it('a blank value is stored as blank, which is how a number is taken down', async () => {
    const { service, upsert } = serviceWith([{ key: 'rider.supportPhone', value: '+911800123456' }]);
    await service.update('admin-1', { 'rider.supportPhone': '   ' });
    expect(upsert.mock.calls[0][0].update.value).toBe('');
  });

  it.each([
    ['rider.supportPhone', '9876543210'],
    ['rider.emergencyPhone', 'call me'],
    ['rider.companyUpiId', 'not-a-vpa'],
  ] as const)('refuses %s = %j with a sentence, and writes nothing', async (key, value) => {
    const { service, prisma, log } = serviceWith([]);
    await expect(service.update('admin-1', { [key]: value })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('one bad value refuses the whole patch, so a good commission rate beside it is not half-applied', async () => {
    const { service, prisma } = serviceWith([]);
    await expect(service.update('admin-1', { commissionPct: 12, 'rider.supportPhone': 'nope' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('are private: the anonymous settings endpoint never carries them', async () => {
    const { service } = serviceWith([{ key: 'rider.supportPhone', value: '+911800123456' }]);
    expect(Object.keys(await service.getPublic())).not.toContain('rider.supportPhone');
  });
});

/**
 * R4 round 3. `PATCH /admin/settings` is one `settings`-scoped route, and two
 * of the rider keys steer something a `settings` admin is not otherwise
 * trusted with: `rider.companyUpiId` is where riders' cash deposits go
 * (finance's), `rider.emergencyPhone` is what the SOS button dials (the rider
 * desk's). A `settings`-only sub-admin typing their own UPI id would have
 * redirected every deposit after it, with only an audit row to show for it.
 */
describe('rider.* settings that need a second section', () => {
  const ROWS = [
    { key: 'rider.companyUpiId', value: 'homekrafted@okhdfcbank' },
    { key: 'rider.emergencyPhone', value: '+911722700000' },
    { key: 'rider.supportPhone', value: '+911800123456' },
  ];

  it('refuses a settings-only admin changing the company UPI id — 403 naming finance — and writes and audits nothing', async () => {
    const { service, prisma, log } = serviceWith(ROWS, ['settings']);
    const attempt = service.update('admin-1', { 'rider.companyUpiId': 'mine@ybl' });
    await expect(attempt).rejects.toBeInstanceOf(ForbiddenException);
    await expect(attempt).rejects.toThrow(/finance/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('refuses a settings-only admin changing the emergency number — 403 naming riders — and writes nothing', async () => {
    const { service, prisma } = serviceWith(ROWS, ['settings', 'finance']);
    const attempt = service.update('admin-1', { 'rider.emergencyPhone': '+919999999999' });
    await expect(attempt).rejects.toBeInstanceOf(ForbiddenException);
    await expect(attempt).rejects.toThrow(/riders/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('holding the other section is not enough: finance does not cover the emergency number, riders does not cover the UPI id', async () => {
    const financeOnly = serviceWith(ROWS, ['settings', 'finance']);
    await expect(financeOnly.service.update('admin-1', { 'rider.emergencyPhone': '+919999999999' })).rejects.toBeInstanceOf(ForbiddenException);
    const ridersOnly = serviceWith(ROWS, ['settings', 'riders']);
    await expect(ridersOnly.service.update('admin-1', { 'rider.companyUpiId': 'mine@ybl' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets finance change the UPI id and riders change the emergency number, each written and audited', async () => {
    const finance = serviceWith(ROWS, ['settings', 'finance']);
    await finance.service.update('admin-1', { 'rider.companyUpiId': ' new@ybl ' });
    expect(finance.upsert.mock.calls.map((call) => [call[0].where.key, call[0].update.value])).toEqual([['rider.companyUpiId', 'new@ybl']]);
    expect(finance.log).toHaveBeenCalledTimes(1);

    const riders = serviceWith(ROWS, ['settings', 'riders']);
    await riders.service.update('admin-1', { 'rider.emergencyPhone': '+91 172 2711111' });
    expect(riders.upsert.mock.calls.map((call) => [call[0].where.key, call[0].update.value])).toEqual([['rider.emergencyPhone', '+911722711111']]);
  });

  it('a value resent unchanged is not a change: a settings-only admin saving the commission with all three rider keys in the body is not locked out, and the caller’s sections are not even read', async () => {
    const { service, upsert, findUser } = serviceWith(ROWS, ['settings']);
    await service.update('admin-1', {
      commissionPct: 15,
      'rider.companyUpiId': ' homekrafted@okhdfcbank ', // same value, different spacing
      'rider.emergencyPhone': '+91 172 2700000', // same number, typed the human way
      'rider.supportPhone': '+911800123456',
    });
    expect(findUser).not.toHaveBeenCalled();
    expect(upsert).toHaveBeenCalled();
  });

  it('the support phone stays a settings matter: a settings-only admin changes it, and the caller’s sections are not read', async () => {
    const { service, upsert, findUser } = serviceWith(ROWS, ['settings']);
    await service.update('admin-1', { 'rider.supportPhone': '+911800999999' });
    expect(findUser).not.toHaveBeenCalled();
    expect(upsert.mock.calls.map((call) => call[0].where.key)).toEqual(['rider.supportPhone']);
  });

  it('a bad value is still a 400 for an admin who lacks the section — validation comes first, so the sentence says what a good value looks like', async () => {
    const { service } = serviceWith(ROWS, ['settings']);
    await expect(service.update('admin-1', { 'rider.companyUpiId': 'not-a-vpa' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('one refused key refuses the whole patch: a permitted commission change beside a forbidden UPI change is not half-applied', async () => {
    const { service, prisma, upsert } = serviceWith(ROWS, ['settings']);
    await expect(service.update('admin-1', { commissionPct: 12, 'rider.companyUpiId': 'mine@ybl' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('reads the caller’s sections from the database for the admin who is asking — the same source the scope guard trusts, never the request', async () => {
    const { service, findUser } = serviceWith(ROWS, ['settings', 'finance']);
    await service.update('admin-42', { 'rider.companyUpiId': 'new@ybl' });
    expect(findUser).toHaveBeenCalledWith({ where: { id: 'admin-42' }, select: { adminScopes: true } });
  });
});
