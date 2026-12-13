import { nextFeaturedUntil, placementStatus } from '../../src/admin/featured-placements.service';

describe('paid featured placement dates', () => {
  const dec20 = new Date('2026-12-20T00:00:00Z');
  const dec27 = new Date('2026-12-27T00:00:00Z');

  it('a listing nobody featured is featured until the placement ends', () => {
    expect(nextFeaturedUntil(false, null, dec20)).toEqual(dec20);
  });

  it("never shortens an admin's open-ended feature", () => {
    expect(nextFeaturedUntil(true, null, dec20)).toBeNull();
  });

  it('a second placement extends, never cuts, a running one', () => {
    expect(nextFeaturedUntil(true, dec20, dec27)).toEqual(dec27);
    expect(nextFeaturedUntil(true, dec27, dec20)).toEqual(dec27);
  });

  it('ignores a stale end on a listing that is no longer featured', () => {
    expect(nextFeaturedUntil(false, dec27, dec20)).toEqual(dec20);
  });

  it('reads running, ended and removed', () => {
    const now = new Date('2026-12-21T00:00:00Z');
    expect(placementStatus(dec27, true, now)).toBe('running');
    expect(placementStatus(dec20, true, now)).toBe('ended');
    expect(placementStatus(dec27, false, now)).toBe('removed');
  });
});
