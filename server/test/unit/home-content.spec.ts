import { isSitePath, parseStoredHomeContent, sanitiseHomeContent } from '../../src/common/home-content';

describe('home page content (2026-12-13)', () => {
  it('trims, drops blanks, and keeps what was set', () => {
    const result = sanitiseHomeContent({ heroTitle: '  Warm winters  ', heroBody: '   ', promos: [{ title: 'Gifts' }, {}] });
    expect(result).toEqual({ ok: true, content: { heroTitle: 'Warm winters', promos: [{ title: 'Gifts' }, {}] } });
  });

  it('refuses text past its cap with a sentence', () => {
    const result = sanitiseHomeContent({ heroTitle: 'x'.repeat(81) });
    expect(result).toEqual({ ok: false, error: 'heroTitle can be at most 80 characters.' });
  });

  it.each(['https://evil.example', '//evil.example', 'javascript:alert(1)', '/\\evil.example', 'gifts', '/a b'])(
    'refuses a link that is not a path on this site: %s',
    (href) => {
      expect(isSitePath(href)).toBe(false);
      expect(sanitiseHomeContent({ promos: [{ ctaHref: href }] }).ok).toBe(false);
    },
  );

  it.each(['/gifts', '/#winter-edit', '/shop?category=sweets'])('takes an on-site path: %s', (href) => {
    expect(sanitiseHomeContent({ promos: [{ ctaHref: href }] }).ok).toBe(true);
  });

  it('allows two promo banners, no more', () => {
    expect(sanitiseHomeContent({ promos: [{}, {}, {}] }).ok).toBe(false);
  });

  it('serves nothing from a stored row that is corrupt or no longer valid', () => {
    expect(parseStoredHomeContent('{not json')).toEqual({});
    expect(parseStoredHomeContent(JSON.stringify({ promos: [{ ctaHref: '//evil' }] }))).toEqual({});
    expect(parseStoredHomeContent(JSON.stringify({ launchTitle: 'New Year' }))).toEqual({ launchTitle: 'New Year' });
  });
});
