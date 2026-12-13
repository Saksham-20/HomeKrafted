import { istWeekKey, weeklyEmailDue } from '../../src/maker-invites/seller-weekly';

describe('weekly HomeKrafter email timing', () => {
  // 2026-12-14 is a Monday. 04:30Z = 10:00 IST.
  const mon0959 = new Date('2026-12-14T04:29:00Z');
  const mon1000 = new Date('2026-12-14T04:30:00Z');
  const tue = new Date('2026-12-15T06:00:00Z');

  it('is due once on Monday from 10:00 India time', () => {
    expect(weeklyEmailDue(mon0959, undefined)).toBeNull();
    expect(weeklyEmailDue(mon1000, undefined)).toBe('2026-12-14');
    expect(weeklyEmailDue(mon1000, '2026-12-14')).toBeNull();
    expect(weeklyEmailDue(mon1000, '2026-12-07')).toBe('2026-12-14');
  });

  it('never goes on another day', () => {
    expect(weeklyEmailDue(tue, '2026-12-07')).toBeNull();
  });

  it('keys a week by its Monday in India, across the UTC date line', () => {
    expect(istWeekKey(new Date('2026-12-13T19:00:00Z'))).toBe('2026-12-14'); // Mon 00:30 IST
    expect(istWeekKey(new Date('2026-12-13T18:00:00Z'))).toBe('2026-12-07'); // Sun 23:30 IST
    expect(istWeekKey(tue)).toBe('2026-12-14');
  });
});

describe('weekly HomeKrafter email words', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { weeklyBody } = require('../../src/maker-invites/seller-weekly-email.service');
  const base = { orders: 0, isMakerOfWeek: false, link: 'https://x/sell?invite=A', friends: 0, friendsLive: 0 };

  it('leads with the Maker of the week, theirs or someone else', () => {
    expect(weeklyBody({ ...base, isMakerOfWeek: true })).toMatch(/^You're this week's Maker of the week/);
    expect(weeklyBody({ ...base, makerOfWeekName: 'Amber Kitchen' })).toMatch(/^This week's Maker of the week is Amber Kitchen/);
  });

  it('counts orders in words, and always carries the invite link', () => {
    expect(weeklyBody({ ...base, orders: 1 })).toContain('received 1 order.');
    expect(weeklyBody({ ...base, orders: 3 })).toContain('received 3 orders.');
    expect(weeklyBody(base)).toContain('https://x/sell?invite=A');
  });

  it('mentions friends only once there are some', () => {
    expect(weeklyBody(base)).not.toContain('joined through your link');
    expect(weeklyBody({ ...base, friends: 2, friendsLive: 1 })).toContain('2 makers have joined through your link, 1 with a live shop.');
  });
});
