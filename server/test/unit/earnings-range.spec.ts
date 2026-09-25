import {
  earningsWindow,
  istDateOf,
  isPayoutPeriodOver,
  payoutDeliveredAtWindow,
  payoutWindowsOverlap,
  storedPayoutWindow,
} from '../../src/rider/earnings-range';

/**
 * `GET /rider/earnings?from&to` — a bare date is a whole calendar day in
 * IST. Every expected instant below is worked out by hand from IST = UTC+05:30:
 * midnight IST is 18:30 UTC the day before.
 */
describe('earnings window', () => {
  const inWindow = (window: ReturnType<typeof earningsWindow>, instant: string): boolean => {
    const t = new Date(instant).getTime();
    if (window.gte && t < window.gte.getTime()) return false;
    if (window.lt && t >= window.lt.getTime()) return false;
    if (window.lte && t > window.lte.getTime()) return false;
    return true;
  };

  it('a bare `from` starts at midnight IST, which is 18:30 UTC the evening before', () => {
    expect(earningsWindow('2026-09-14', undefined).gte?.toISOString()).toBe('2026-09-13T18:30:00.000Z');
  });

  it('a bare `to` ends at the start of the NEXT day IST, exclusive', () => {
    const w = earningsWindow(undefined, '2026-09-20');
    expect(w.lt?.toISOString()).toBe('2026-09-20T18:30:00.000Z');
    expect(w.lte).toBeUndefined();
  });

  it('a delivery on the last day of the range is inside it (Sunday 15:00 IST, in the week Monday 14 to Sunday 20 September)', () => {
    const w = earningsWindow('2026-09-14', '2026-09-20');
    expect(inWindow(w, '2026-09-20T09:30:00.000Z')).toBe(true); // Sunday 15:00 IST
    expect(inWindow(w, '2026-09-20T18:29:59.000Z')).toBe(true); // Sunday 23:59:59 IST
  });

  it('a delivery just after the last day, or just before the first, is outside it', () => {
    const w = earningsWindow('2026-09-14', '2026-09-20');
    expect(inWindow(w, '2026-09-20T18:30:00.000Z')).toBe(false); // Monday 00:00:00 IST
    expect(inWindow(w, '2026-09-13T18:29:59.000Z')).toBe(false); // Sunday 23:59:59 IST, the week before
    expect(inWindow(w, '2026-09-13T18:30:00.000Z')).toBe(true); // Monday 00:00:00 IST, the first instant
  });

  it('a delivery at 02:00 IST on the first day belongs to that day, though it is the previous day in UTC', () => {
    const w = earningsWindow('2026-09-14', '2026-09-20');
    expect(inWindow(w, '2026-09-13T20:30:00.000Z')).toBe(true); // Monday 02:00 IST
  });

  it('a full timestamp keeps its old meaning: an instant, `to` inclusive', () => {
    const w = earningsWindow('2026-09-14T00:00:00.000Z', '2026-09-20T09:30:00.000Z');
    expect(w.gte?.toISOString()).toBe('2026-09-14T00:00:00.000Z');
    expect(w.lte?.toISOString()).toBe('2026-09-20T09:30:00.000Z');
    expect(w.lt).toBeUndefined();
    expect(inWindow(w, '2026-09-20T09:30:00.000Z')).toBe(true);
    expect(inWindow(w, '2026-09-20T09:30:00.001Z')).toBe(false);
  });

  it('either bound may be absent, and neither is then invented', () => {
    expect(earningsWindow(undefined, undefined)).toEqual({});
    expect(earningsWindow('2026-09-14', undefined).lt).toBeUndefined();
    expect(earningsWindow(undefined, '2026-09-20').gte).toBeUndefined();
  });
});

/**
 * The window a payout period covers. The admin panel sends a period as
 * `<from>T00:00:00.000Z` and `<to>T23:59:59.999Z`; the rider's own Earnings
 * screen counts the same Monday to Sunday as IST days (`earningsWindow`), so
 * the payout has to as well or the two disagree about a delivery at
 * 02:00 IST on the Monday. IST = UTC+05:30, so midnight IST is 18:30 UTC the
 * evening before; every instant below is worked out from that.
 */
describe('payout window', () => {
  const inWindow = (window: { gte: Date; lte: Date }, instant: string): boolean => {
    const t = new Date(instant).getTime();
    return t >= window.gte.getTime() && t <= window.lte.getTime();
  };

  const week = payoutDeliveredAtWindow('2026-09-14T00:00:00.000Z', '2026-09-20T23:59:59.999Z');

  it('a panel period is read as whole IST days: first instant is Monday 00:00 IST (Sunday 18:30 UTC), last is Sunday 23:59:59.999 IST', () => {
    expect(week.gte.toISOString()).toBe('2026-09-13T18:30:00.000Z');
    expect(week.lte.toISOString()).toBe('2026-09-20T18:29:59.999Z');
  });

  it('a delivery at 02:00 IST on the Monday is in that week’s payout, not the previous week’s', () => {
    const previous = payoutDeliveredAtWindow('2026-09-07T00:00:00.000Z', '2026-09-13T23:59:59.999Z');
    const monday0200Ist = '2026-09-13T20:30:00.000Z';
    expect(inWindow(week, monday0200Ist)).toBe(true);
    expect(inWindow(previous, monday0200Ist)).toBe(false);
  });

  it('a delivery at 23:30 IST on the Sunday is still in the week — and the first minute of the next Monday is not', () => {
    expect(inWindow(week, '2026-09-20T18:00:00.000Z')).toBe(true); // Sunday 23:30 IST
    expect(inWindow(week, '2026-09-20T18:29:59.999Z')).toBe(true); // Sunday 23:59:59.999 IST
    expect(inWindow(week, '2026-09-20T18:30:00.000Z')).toBe(false); // Monday 00:00 IST
  });

  it('two consecutive panel weeks never share or drop an instant', () => {
    const next = payoutDeliveredAtWindow('2026-09-21T00:00:00.000Z', '2026-09-27T23:59:59.999Z');
    // The next week starts the millisecond after this one ends.
    expect(next.gte.getTime() - week.lte.getTime()).toBe(1);
  });

  it('a one-day panel period is that one IST day', () => {
    const day = payoutDeliveredAtWindow('2026-09-14T00:00:00.000Z', '2026-09-14T23:59:59.999Z');
    expect(day.gte.toISOString()).toBe('2026-09-13T18:30:00.000Z');
    expect(day.lte.toISOString()).toBe('2026-09-14T18:29:59.999Z');
  });

  it('bare dates are the same IST days, the last one included', () => {
    expect(payoutDeliveredAtWindow('2026-09-14', '2026-09-20')).toEqual(week);
  });

  it('an explicit instant range is an instant range, exactly as given, `to` inclusive', () => {
    const w = payoutDeliveredAtWindow('2026-09-14T10:30:00.000Z', '2026-09-20T09:30:00.000Z');
    expect(w.gte.toISOString()).toBe('2026-09-14T10:30:00.000Z');
    expect(w.lte.toISOString()).toBe('2026-09-20T09:30:00.000Z');
  });

  it('a range that starts on a UTC midnight but does not end on a day boundary is still an instant range', () => {
    const w = payoutDeliveredAtWindow('2026-09-14T00:00:00.000Z', '2026-09-20T09:30:00.000Z');
    expect(w.gte.toISOString()).toBe('2026-09-14T00:00:00.000Z');
    expect(w.lte.toISOString()).toBe('2026-09-20T09:30:00.000Z');
  });

  it('the day before and the day after the period are outside it', () => {
    expect(inWindow(week, '2026-09-13T12:00:00.000Z')).toBe(false); // Sunday 17:30 IST, the week before
    expect(inWindow(week, '2026-09-21T12:00:00.000Z')).toBe(false); // Monday 17:30 IST, the week after
  });
});

/**
 * When a payout period may be cut, and when two of them cover the same
 * days (R4 round 2). IST = UTC+05:30, so midnight IST is 18:30 UTC the
 * evening before; every instant is worked out from that.
 */
describe('istDateOf', () => {
  it('is the IST calendar day: 23:59:59.999 IST on the 20th is still the 20th, and the next millisecond is the 21st', () => {
    expect(istDateOf(new Date('2026-09-20T18:29:59.999Z'))).toBe('2026-09-20');
    expect(istDateOf(new Date('2026-09-20T18:30:00.000Z'))).toBe('2026-09-21');
  });

  it('01:30 IST on the 21st is the 21st although the UTC date is still the 20th', () => {
    expect(istDateOf(new Date('2026-09-20T20:00:00.000Z'))).toBe('2026-09-21');
  });
});

describe('isPayoutPeriodOver — a period is cut only once its last IST day has finished', () => {
  const week = payoutDeliveredAtWindow('2026-09-14T00:00:00.000Z', '2026-09-20T23:59:59.999Z'); // last IST day: Sunday 20th

  it('is not over on the last day itself, at any hour of it', () => {
    expect(isPayoutPeriodOver(week, new Date('2026-09-20T05:00:00.000Z'))).toBe(false); // Sunday 10:30 IST
    expect(isPayoutPeriodOver(week, new Date('2026-09-20T18:29:59.999Z'))).toBe(false); // Sunday 23:59:59.999 IST
  });

  it('is over from Monday 00:00 IST — which is still Sunday in UTC, so the check is not a UTC one', () => {
    expect(isPayoutPeriodOver(week, new Date('2026-09-20T18:30:00.000Z'))).toBe(true);
    expect(isPayoutPeriodOver(week, new Date('2026-09-20T20:00:00.000Z'))).toBe(true); // 01:30 IST on the 21st, 20th in UTC
  });

  it('is not over before its last day has come', () => {
    expect(isPayoutPeriodOver(week, new Date('2026-09-18T12:00:00.000Z'))).toBe(false);
  });

  it('a bare-date period and the panel’s UTC-bounds period agree, because they are the same days', () => {
    const bare = payoutDeliveredAtWindow('2026-09-14', '2026-09-20');
    const now = new Date('2026-09-20T18:29:59.999Z');
    expect(isPayoutPeriodOver(bare, now)).toBe(isPayoutPeriodOver(week, now));
  });

  it('an explicit instant range ending on the afternoon of the 20th has the 20th as its last day, so it is not over that evening', () => {
    const instants = payoutDeliveredAtWindow('2026-09-14T10:30:00.000Z', '2026-09-20T10:30:00.000Z'); // ends 16:00 IST on the 20th
    expect(isPayoutPeriodOver(instants, new Date('2026-09-20T12:00:00.000Z'))).toBe(false);
    expect(isPayoutPeriodOver(instants, new Date('2026-09-20T18:30:00.000Z'))).toBe(true);
  });
});

describe('storedPayoutWindow — the days a payout row already covers, from the two instants it kept', () => {
  it('a row cut from the panel’s UTC bounds covers the whole IST days, exactly as the request did', () => {
    const stored = storedPayoutWindow(new Date('2026-09-14T00:00:00.000Z'), new Date('2026-09-20T23:59:59.999Z'));
    expect(stored).toEqual(payoutDeliveredAtWindow('2026-09-14T00:00:00.000Z', '2026-09-20T23:59:59.999Z'));
  });

  it('a row cut from bare dates (stored as UTC midnights) covers the same days, the last one included', () => {
    const stored = storedPayoutWindow(new Date('2026-09-14'), new Date('2026-09-20'));
    expect(stored.gte.toISOString()).toBe('2026-09-13T18:30:00.000Z');
    expect(stored.lte.toISOString()).toBe('2026-09-20T18:29:59.999Z');
  });

  it('a row cut from real instants keeps them exactly', () => {
    const stored = storedPayoutWindow(new Date('2026-09-14T10:30:00.000Z'), new Date('2026-09-20T09:30:00.000Z'));
    expect(stored.gte.toISOString()).toBe('2026-09-14T10:30:00.000Z');
    expect(stored.lte.toISOString()).toBe('2026-09-20T09:30:00.000Z');
  });
});

describe('payoutWindowsOverlap — the same delivery must never be paid twice', () => {
  const days = (from: string, to: string) => payoutDeliveredAtWindow(`${from}T00:00:00.000Z`, `${to}T23:59:59.999Z`);

  it('14–20 September and 14–21 September overlap: the second would pay the whole first week again', () => {
    expect(payoutWindowsOverlap(days('2026-09-14', '2026-09-20'), days('2026-09-14', '2026-09-21'))).toBe(true);
    expect(payoutWindowsOverlap(days('2026-09-14', '2026-09-21'), days('2026-09-14', '2026-09-20'))).toBe(true);
  });

  it('two periods that share only their boundary day overlap (both include the Sunday 20th)', () => {
    expect(payoutWindowsOverlap(days('2026-09-14', '2026-09-20'), days('2026-09-20', '2026-09-26'))).toBe(true);
  });

  it('consecutive weeks do not overlap: the next one starts the millisecond after the last ends', () => {
    expect(payoutWindowsOverlap(days('2026-09-14', '2026-09-20'), days('2026-09-21', '2026-09-27'))).toBe(false);
    expect(payoutWindowsOverlap(days('2026-09-21', '2026-09-27'), days('2026-09-14', '2026-09-20'))).toBe(false);
  });

  it('a period wholly inside another overlaps it', () => {
    expect(payoutWindowsOverlap(days('2026-09-01', '2026-09-30'), days('2026-09-14', '2026-09-20'))).toBe(true);
  });

  it('a stored bare-date row overlaps a panel-bounds request for the same week', () => {
    const stored = storedPayoutWindow(new Date('2026-09-14'), new Date('2026-09-20'));
    expect(payoutWindowsOverlap(stored, days('2026-09-14', '2026-09-21'))).toBe(true);
    expect(payoutWindowsOverlap(stored, days('2026-09-21', '2026-09-27'))).toBe(false);
  });
});
