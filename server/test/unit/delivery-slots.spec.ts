import { BadRequestException } from '@nestjs/common';
import {
  assertScheduledDate,
  expressOpen,
  istDateString,
  planDelivery,
} from '../../src/common/delivery/slots';

/**
 * Occasion delivery slots (2026-11-29). The box runs UTC and its buyers are
 * in IST, so every rule here is pinned to IST dates and hours.
 */
// 10:00 IST on Sat 5 Dec 2026 = 04:30 UTC.
const MORNING_IST = new Date('2026-12-05T04:30:00.000Z');
// 18:30 IST the same day = 13:00 UTC.
const EVENING_IST = new Date('2026-12-05T13:00:00.000Z');
// 00:30 IST on the 6th = 19:00 UTC on the 5th — the UTC date lags behind.
const JUST_AFTER_MIDNIGHT_IST = new Date('2026-12-05T19:00:00.000Z');

const base = {
  scheduled: true,
  campus: false,
  express: false,
  shipments: [] as { addressId: string; deliveryDate?: string; deliverySlot?: string }[],
  addressIds: ['a1'],
  expressFee: 149,
  now: MORNING_IST,
};

describe('IST dates', () => {
  it('reads today in IST, not UTC', () => {
    expect(istDateString(JUST_AFTER_MIDNIGHT_IST)).toBe('2026-12-06');
    expect(istDateString(MORNING_IST, 1)).toBe('2026-12-06');
  });

  it('closes express at 5 PM IST', () => {
    expect(expressOpen(MORNING_IST)).toBe(true);
    expect(expressOpen(EVENING_IST)).toBe(false);
  });

  it('accepts tomorrow to a week ahead, and nothing else', () => {
    expect(assertScheduledDate('2026-12-06', MORNING_IST)).toBe('2026-12-06');
    expect(assertScheduledDate('2026-12-12T00:00:00.000Z', MORNING_IST)).toBe('2026-12-12');
    expect(() => assertScheduledDate('2026-12-05', MORNING_IST)).toThrow(BadRequestException);
    expect(() => assertScheduledDate('2026-12-13', MORNING_IST)).toThrow(BadRequestException);
    expect(() => assertScheduledDate(undefined, MORNING_IST)).toThrow(BadRequestException);
  });
});

describe('planDelivery', () => {
  it('records the chosen date and slot on a scheduled basket', () => {
    const plan = planDelivery({
      ...base,
      shipments: [{ addressId: 'a1', deliveryDate: '2026-12-08', deliverySlot: 'evening' }],
    });
    expect(plan.express).toBe(false);
    expect(plan.expressFee).toBe(0);
    expect(plan.byAddress.get('a1')).toEqual({ deliveryDate: '2026-12-08', deliverySlot: 'evening' });
  });

  it('accepts a scheduled basket with no slot (an installed app predates the picker)', () => {
    const plan = planDelivery({ ...base, shipments: [{ addressId: 'a1', deliveryDate: '2026-12-06' }] });
    expect(plan.byAddress.get('a1')).toEqual({ deliveryDate: '2026-12-06' });
  });

  it('sets today and the express slot, and charges the fee once per order', () => {
    const plan = planDelivery({ ...base, express: true, addressIds: ['a1', 'a2'] });
    expect(plan.express).toBe(true);
    expect(plan.expressFee).toBe(149);
    expect(plan.byAddress.get('a1')).toEqual({ deliveryDate: '2026-12-05', deliverySlot: 'express' });
    expect(plan.byAddress.get('a2')).toEqual({ deliveryDate: '2026-12-05', deliverySlot: 'express' });
  });

  it('refuses express when it is switched off or past the cutoff', () => {
    expect(() => planDelivery({ ...base, express: true, expressFee: 0 })).toThrow(/isn't offered/);
    expect(() => planDelivery({ ...base, express: true, now: EVENING_IST })).toThrow(/closes at 5 PM/);
  });

  it('refuses a slot on a basket with no scheduled-delivery line, or on campus', () => {
    const asked = [{ addressId: 'a1', deliveryDate: '2026-12-08', deliverySlot: 'morning' }];
    expect(() => planDelivery({ ...base, scheduled: false, shipments: asked })).toThrow(/cakes, flowers/);
    expect(() => planDelivery({ ...base, campus: true, shipments: asked })).toThrow(/Campus/);
    expect(() => planDelivery({ ...base, scheduled: false, express: true })).toThrow(BadRequestException);
  });

  it('refuses a past date even with a valid slot', () => {
    expect(() =>
      planDelivery({ ...base, shipments: [{ addressId: 'a1', deliveryDate: '2026-12-04', deliverySlot: 'night' }] }),
    ).toThrow(/no longer available/);
  });

  it('passes an unscheduled basket through unchanged', () => {
    const plan = planDelivery({
      ...base,
      scheduled: false,
      shipments: [{ addressId: 'a1', deliveryDate: '2026-12-09' }],
    });
    expect(plan).toEqual({ express: false, expressFee: 0, byAddress: new Map([['a1', { deliveryDate: '2026-12-09' }]]) });
  });
});
