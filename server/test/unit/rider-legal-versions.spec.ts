import {
  RIDER_AGREEMENT_VERSION,
  RIDER_LEGAL_EFFECTIVE_DATE,
  RIDER_PRIVACY_VERSION,
  buildRiderLegal,
  staleConsentSentence,
} from '../../src/rider/legal-versions';

/**
 * R4 — the version strings a rider's consent is recorded against. Expected
 * values are the contract's own literals (docs/RIDER-APP.md §10 R4, the
 * server contract), not copied from a run.
 */
describe('rider legal versions', () => {
  it('pins the published version strings and effective date', () => {
    expect(RIDER_AGREEMENT_VERSION).toBe('2026-09-25.1');
    expect(RIDER_PRIVACY_VERSION).toBe('2026-09-25.1');
    expect(RIDER_LEGAL_EFFECTIVE_DATE).toBe('2026-09-25');
  });

  it('keeps each version inside the consents DTO’s 20-character cap, or nobody could ever accept it', () => {
    // `RiderConsentsDto` declares `@MaxLength(20)` on both fields.
    expect(RIDER_AGREEMENT_VERSION.length).toBeLessThanOrEqual(20);
    expect(RIDER_PRIVACY_VERSION.length).toBeLessThanOrEqual(20);
  });

  it('starts each version with the effective date, so a version names the day it took effect', () => {
    expect(RIDER_AGREEMENT_VERSION.startsWith(RIDER_LEGAL_EFFECTIVE_DATE)).toBe(true);
    expect(RIDER_PRIVACY_VERSION.startsWith(RIDER_LEGAL_EFFECTIVE_DATE)).toBe(true);
  });
});

describe('staleConsentSentence', () => {
  it('is null when nothing was sent — each consent is independent, so an absent one is not checked', () => {
    expect(staleConsentSentence({})).toBeNull();
  });

  it('is null when what was sent is the current version', () => {
    expect(
      staleConsentSentence({ agreementVersion: '2026-09-25.1', privacyVersion: '2026-09-25.1' }),
    ).toBeNull();
    expect(staleConsentSentence({ agreementVersion: '2026-09-25.1' })).toBeNull();
    expect(staleConsentSentence({ privacyVersion: '2026-09-25.1' })).toBeNull();
  });

  it('refuses the pre-R4 draft string the rider app shipped with', () => {
    const sentence = staleConsentSentence({ agreementVersion: 'draft-2026-09-14' });
    expect(sentence).not.toBeNull();
    expect(sentence).toContain('Rider Agreement');
    expect(sentence).not.toContain('Privacy Policy');
  });

  it('names only the document that is stale', () => {
    const sentence = staleConsentSentence({ agreementVersion: '2026-09-25.1', privacyVersion: '1.0' });
    expect(sentence).toContain('Privacy Policy');
    expect(sentence).not.toContain('Rider Agreement');
  });

  it('names both when both are stale, and agrees the verb', () => {
    const sentence = staleConsentSentence({ agreementVersion: '1.0', privacyVersion: '1.0' });
    expect(sentence).toContain('Rider Agreement and Privacy Policy have changed');
  });

  it('says what to do next and blames the likeliest cause (an out-of-date app)', () => {
    const sentence = staleConsentSentence({ agreementVersion: '1.0' }) as string;
    expect(sentence).toMatch(/reopen/i);
    expect(sentence).toMatch(/app may also be out of date/i);
  });

  it('treats an empty string as a wrong version, not as "absent"', () => {
    // `undefined` means "not sent"; `""` was sent and is not the current text.
    expect(staleConsentSentence({ agreementVersion: '' })).not.toBeNull();
  });
});

describe('buildRiderLegal', () => {
  it('builds absolute document URLs from the site origin and carries the versions', () => {
    const legal = buildRiderLegal({ siteUrl: 'https://homekrafted.in', supportPhone: null, emergencyPhone: '112' });
    expect(legal).toEqual({
      agreementVersion: '2026-09-25.1',
      privacyVersion: '2026-09-25.1',
      effectiveDate: '2026-09-25',
      agreementUrl: 'https://homekrafted.in/rider/terms',
      privacyUrl: 'https://homekrafted.in/rider/privacy',
      supportPhone: null,
      emergencyPhone: '112',
    });
  });

  it('tolerates a trailing slash on the origin instead of emitting //rider/terms', () => {
    const legal = buildRiderLegal({ siteUrl: 'https://homekrafted.in/', supportPhone: '+911234567890', emergencyPhone: '112' });
    expect(legal.agreementUrl).toBe('https://homekrafted.in/rider/terms');
    expect(legal.supportPhone).toBe('+911234567890');
  });
});
