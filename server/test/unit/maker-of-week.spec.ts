import { MAKER_BLURB_MAX, parseStoredMakerOfTheWeek, sanitiseMakerOfTheWeek } from '../../src/common/maker-of-week';

describe('maker of the week', () => {
  it('accepts a pick and trims the blurb', () => {
    expect(sanitiseMakerOfTheWeek({ vendorId: 'vd1', blurb: '  Lovely candles. ', weekOf: '2026-12-14' })).toEqual({
      ok: true,
      value: { vendorId: 'vd1', blurb: 'Lovely candles.', weekOf: '2026-12-14' },
    });
  });

  it('reads an empty pick as nobody', () => {
    expect(sanitiseMakerOfTheWeek({})).toEqual({ ok: true, value: null });
  });

  it('refuses what it cannot show', () => {
    expect(sanitiseMakerOfTheWeek({ vendorId: 'vd1', blurb: '', weekOf: '2026-12-14' }).ok).toBe(false);
    expect(sanitiseMakerOfTheWeek({ vendorId: 'vd1', blurb: 'x'.repeat(MAKER_BLURB_MAX + 1), weekOf: '2026-12-14' }).ok).toBe(false);
    expect(sanitiseMakerOfTheWeek({ vendorId: 'vd1', blurb: 'ok', weekOf: 'next week' }).ok).toBe(false);
    expect(sanitiseMakerOfTheWeek([]).ok).toBe(false);
  });

  it('reads anything broken in storage as nobody', () => {
    expect(parseStoredMakerOfTheWeek(undefined)).toBeNull();
    expect(parseStoredMakerOfTheWeek('not json')).toBeNull();
    expect(parseStoredMakerOfTheWeek('{"vendorId":"vd1"}')).toBeNull();
  });
});
