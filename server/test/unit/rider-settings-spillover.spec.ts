import { MAX_SPILLOVER_RINGS, RIDER_SETTINGS_DEFAULTS, RiderSettingsService } from '../../src/rider/rider-settings.service';

/**
 * R7 — `rider.spilloverRings`, read through the same `PlatformSetting` rows as its
 * siblings. Default 1, clamped 0..3, `numberOr` fallback for anything unreadable.
 * 0 is the hard edge (exactly the pre-R7 circle behaviour), so the clamp must never
 * push a 0 up and must never let an absurd value through.
 */

function serviceWith(rows: Record<string, string>) {
  const prisma = {
    platformSetting: {
      findMany: jest.fn().mockResolvedValue(Object.entries(rows).map(([key, value]) => ({ key, value }))),
    },
  };
  return new RiderSettingsService(prisma as never);
}

const rings = async (raw?: string) =>
  (await serviceWith(raw === undefined ? {} : { 'rider.spilloverRings': raw }).get()).spilloverRings;

describe('rider.spilloverRings', () => {
  it('defaults to 1 ring when nobody has set it', async () => {
    expect(await rings()).toBe(1);
    expect(RIDER_SETTINGS_DEFAULTS.spilloverRings).toBe(1);
  });

  it.each([
    ['0', 0],
    ['1', 1],
    ['2', 2],
    ['3', 3],
  ])('reads %s as %i', async (raw, expected) => {
    expect(await rings(raw)).toBe(expected);
  });

  it('clamps to 3: past three rings "near" stops meaning anything', async () => {
    expect(MAX_SPILLOVER_RINGS).toBe(3);
    expect(await rings('4')).toBe(3);
    expect(await rings('50')).toBe(3);
  });

  it('clamps below zero to 0 — the hard edge — and never to a negative ring count', async () => {
    expect(await rings('-1')).toBe(0);
    expect(await rings('-100')).toBe(0);
  });

  it('a fraction is a whole number of rings (rounds toward zero): 2.9 is 2, 0.9 is the hard edge', async () => {
    expect(await rings('2.9')).toBe(2);
    expect(await rings('0.9')).toBe(0);
  });

  it('something unreadable falls back to the default rather than to 0 or NaN', async () => {
    expect(await rings('lots')).toBe(1);
    expect(await rings('Infinity')).toBe(1);
  });

  it('does not disturb its siblings: the other eight numbers still read as before', async () => {
    const s = await serviceWith({ 'rider.spilloverRings': '2', 'rider.offerTimeoutSec': '30' }).get();
    expect(s.offerTimeoutSec).toBe(30);
    expect(s.basePay).toBe(RIDER_SETTINGS_DEFAULTS.basePay);
    expect(s.unassignedAlertMin).toBe(RIDER_SETTINGS_DEFAULTS.unassignedAlertMin);
    expect(s.spilloverRings).toBe(2);
  });
});
