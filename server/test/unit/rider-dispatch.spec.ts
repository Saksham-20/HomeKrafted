import { rankCandidates, DispatchCandidate, DispatchJob, LOCATION_STALE_SECONDS } from '../../src/rider/dispatch';

const NOW = new Date('2026-09-14T12:00:00.000Z');

const JOB: DispatchJob = { pickupLat: 30.7418, pickupLng: 76.7822, codAmount: null }; // Sector 17

function candidate(overrides: Partial<DispatchCandidate> & { riderId: string }): DispatchCandidate {
  return {
    approved: true,
    online: true,
    lastLat: 30.7418,
    lastLng: 76.7822,
    lastLocationAt: NOW,
    hasActiveJob: false,
    alreadyOffered: false,
    zoneEligible: true,
    inZone: true,
    cashBalance: 0,
    cashLimit: 1500,
    deliveriesToday: 0,
    ...overrides,
  };
}

describe('rankCandidates', () => {
  it('ranks the nearer of two eligible riders first', () => {
    const near = candidate({ riderId: 'near', lastLat: 30.742, lastLng: 76.7822 }); // a few hundred metres
    const far = candidate({ riderId: 'far', lastLat: 30.7154, lastLng: 76.758 }); // ~3.2km away (Sector 43)
    const result = rankCandidates({ job: JOB, candidates: [far, near], now: NOW });
    expect(result).toEqual(['near', 'far']);
  });

  it('excludes an unapproved rider', () => {
    const result = rankCandidates({ job: JOB, candidates: [candidate({ riderId: 'r1', approved: false })], now: NOW });
    expect(result).toEqual([]);
  });

  it('excludes an offline rider', () => {
    const result = rankCandidates({ job: JOB, candidates: [candidate({ riderId: 'r1', online: false })], now: NOW });
    expect(result).toEqual([]);
  });

  it('excludes a rider with no location fix at all', () => {
    const result = rankCandidates({
      job: JOB,
      candidates: [candidate({ riderId: 'r1', lastLat: null, lastLng: null, lastLocationAt: null })],
      now: NOW,
    });
    expect(result).toEqual([]);
  });

  it('excludes a rider whose location fix is older than the stale threshold', () => {
    const staleAt = new Date(NOW.getTime() - (LOCATION_STALE_SECONDS + 1) * 1000);
    const result = rankCandidates({ job: JOB, candidates: [candidate({ riderId: 'r1', lastLocationAt: staleAt })], now: NOW });
    expect(result).toEqual([]);
  });

  it('a fix exactly at the stale threshold is still trusted', () => {
    const boundaryAt = new Date(NOW.getTime() - LOCATION_STALE_SECONDS * 1000);
    const result = rankCandidates({ job: JOB, candidates: [candidate({ riderId: 'r1', lastLocationAt: boundaryAt })], now: NOW });
    expect(result).toEqual(['r1']);
  });

  it('excludes a rider already holding an active job', () => {
    const result = rankCandidates({ job: JOB, candidates: [candidate({ riderId: 'r1', hasActiveJob: true })], now: NOW });
    expect(result).toEqual([]);
  });

  it('excludes a rider already offered this exact job (a decline never loops back)', () => {
    const result = rankCandidates({ job: JOB, candidates: [candidate({ riderId: 'r1', alreadyOffered: true })], now: NOW });
    expect(result).toEqual([]);
  });

  it('excludes a rider outside the job\'s zone', () => {
    const result = rankCandidates({ job: JOB, candidates: [candidate({ riderId: 'r1', zoneEligible: false })], now: NOW });
    expect(result).toEqual([]);
  });

  it('excludes a rider who would go over their cash limit on a COD job', () => {
    const codJob: DispatchJob = { ...JOB, codAmount: 600 };
    const overLimit = candidate({ riderId: 'r1', cashBalance: 1000, cashLimit: 1500 }); // 1000 + 600 > 1500
    const result = rankCandidates({ job: codJob, candidates: [overLimit], now: NOW });
    expect(result).toEqual([]);
  });

  it('the same over-balance rider is fine for a prepaid job — the cash limit only filters COD offers', () => {
    const prepaidJob: DispatchJob = { ...JOB, codAmount: null };
    const overLimitForCod = candidate({ riderId: 'r1', cashBalance: 1400, cashLimit: 1500 });
    const result = rankCandidates({ job: prepaidJob, candidates: [overLimitForCod], now: NOW });
    expect(result).toEqual(['r1']);
  });

  it('exactly at the cash limit (not over) is still eligible for COD', () => {
    const codJob: DispatchJob = { ...JOB, codAmount: 500 };
    const atLimit = candidate({ riderId: 'r1', cashBalance: 1000, cashLimit: 1500 }); // 1000 + 500 == 1500
    const result = rankCandidates({ job: codJob, candidates: [atLimit], now: NOW });
    expect(result).toEqual(['r1']);
  });

  it('ties on distance break by fewest deliveries today — spreading the work', () => {
    const busy = candidate({ riderId: 'busy', deliveriesToday: 4 });
    const idle = candidate({ riderId: 'idle', deliveriesToday: 0 });
    // Both at the exact same coordinates, so distance ties exactly.
    const result = rankCandidates({ job: JOB, candidates: [busy, idle], now: NOW });
    expect(result).toEqual(['idle', 'busy']);
  });

  it('returns every eligible rider, not just the winner — the caller offers to ranked[0]', () => {
    const a = candidate({ riderId: 'a', lastLat: 30.742, lastLng: 76.7822 });
    const b = candidate({ riderId: 'b', lastLat: 30.7154, lastLng: 76.758 });
    const result = rankCandidates({ job: JOB, candidates: [a, b], now: NOW });
    expect(result).toHaveLength(2);
  });
});

/**
 * R7 — `inZone` is the first sort key. The job is at Sector 17 (30.7418, 76.7822);
 * one degree of latitude is 111.195 km on the sphere `distanceKm` uses, so a rider
 * 0.0045 deg north is 0.50 km away and one 0.045 deg south is 5.00 km away. Those two
 * figures are hand-derived, not read off the code.
 */
describe('rankCandidates — in-zone first, then distance, then deliveries today (R7)', () => {
  const HALF_KM_NORTH = { lastLat: JOB.pickupLat + 0.0045, lastLng: JOB.pickupLng };
  const FIVE_KM_SOUTH = { lastLat: JOB.pickupLat - 0.045, lastLng: JOB.pickupLng };

  it('a rider 0.5 km away who is only in the spillover ring ranks AFTER a rider 5 km away who is inside the zone', () => {
    const spill = candidate({ riderId: 'spill', ...HALF_KM_NORTH, inZone: false, zoneEligible: true });
    const inside = candidate({ riderId: 'inside', ...FIVE_KM_SOUTH, inZone: true, zoneEligible: true });
    expect(rankCandidates({ job: JOB, candidates: [spill, inside], now: NOW })).toEqual(['inside', 'spill']);
    expect(rankCandidates({ job: JOB, candidates: [inside, spill], now: NOW })).toEqual(['inside', 'spill']);
  });

  it('the spillover rider is still OFFERED when nobody inside is available — eligible and ranked lower, not invisible', () => {
    const spill = candidate({ riderId: 'spill', ...HALF_KM_NORTH, inZone: false, zoneEligible: true });
    expect(rankCandidates({ job: JOB, candidates: [spill], now: NOW })).toEqual(['spill']);
  });

  it('an in-zone rider who is unavailable (busy with another job) leaves the spillover rider first', () => {
    const spill = candidate({ riderId: 'spill', ...HALF_KM_NORTH, inZone: false, zoneEligible: true });
    const busy = candidate({ riderId: 'busy', ...FIVE_KM_SOUTH, inZone: true, hasActiveJob: true });
    expect(rankCandidates({ job: JOB, candidates: [busy, spill], now: NOW })).toEqual(['spill']);
  });

  it('a rider outside both the zone and the ring is not eligible at all, however close', () => {
    const outside = candidate({ riderId: 'outside', ...HALF_KM_NORTH, inZone: false, zoneEligible: false });
    expect(rankCandidates({ job: JOB, candidates: [outside], now: NOW })).toEqual([]);
  });

  it('two in-zone riders are ordered by distance, and so are two spillover riders — inZone is a partition, not a distance', () => {
    const inNear = candidate({ riderId: 'inNear', ...HALF_KM_NORTH, inZone: true });
    const inFar = candidate({ riderId: 'inFar', ...FIVE_KM_SOUTH, inZone: true });
    const spillNear = candidate({ riderId: 'spillNear', lastLat: JOB.pickupLat + 0.009, lastLng: JOB.pickupLng, inZone: false }); // 1.0 km
    const spillFar = candidate({ riderId: 'spillFar', lastLat: JOB.pickupLat + 0.018, lastLng: JOB.pickupLng, inZone: false }); // 2.0 km
    expect(rankCandidates({ job: JOB, candidates: [spillFar, inFar, spillNear, inNear], now: NOW })).toEqual([
      'inNear',
      'inFar',
      'spillNear',
      'spillFar',
    ]);
  });

  it('fewest deliveries today still breaks an exact tie inside a group, and never overrides the zone: a busy in-zone rider beats an idle spillover rider at the same spot', () => {
    const busyInside = candidate({ riderId: 'busyInside', inZone: true, deliveriesToday: 9 });
    const idleSpill = candidate({ riderId: 'idleSpill', inZone: false, deliveriesToday: 0 });
    const idleInside = candidate({ riderId: 'idleInside', inZone: true, deliveriesToday: 0 });
    expect(rankCandidates({ job: JOB, candidates: [idleSpill, busyInside, idleInside], now: NOW })).toEqual([
      'idleInside',
      'busyInside',
      'idleSpill',
    ]);
  });

  it('with every eligible rider in-zone the order is exactly the pre-R7 order (distance, then deliveries) — rings: 0 changes nothing', () => {
    const a = candidate({ riderId: 'a', ...FIVE_KM_SOUTH, inZone: true, deliveriesToday: 0 });
    const b = candidate({ riderId: 'b', ...HALF_KM_NORTH, inZone: true, deliveriesToday: 3 });
    const c = candidate({ riderId: 'c', ...HALF_KM_NORTH, inZone: true, deliveriesToday: 1 });
    expect(rankCandidates({ job: JOB, candidates: [a, b, c], now: NOW })).toEqual(['c', 'b', 'a']);
  });
});
