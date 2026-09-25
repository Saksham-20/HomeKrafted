import { ALERT_NAME_MAX, ALERT_REASON_MAX, plainLabel } from '../../src/rider/notification-text';

/**
 * A rider's own words (their name, their reason for closing an account)
 * become part of an SMS, a WhatsApp message and an inbox row an admin reads
 * as coming from the platform. Every expectation below is worked out by
 * hand from the rules in `notification-text.ts`.
 */
describe('plainLabel', () => {
  it('leaves an ordinary name exactly as it was — dots, initials, hyphens and accents included', () => {
    expect(plainLabel('Asha Verma', 40)).toBe('Asha Verma');
    expect(plainLabel('Dr. K.S. Mr.Singh', 40)).toBe('Dr. K.S. Mr.Singh');
    expect(plainLabel('José Núñez-Ochoa', 40)).toBe('José Núñez-Ochoa');
    expect(plainLabel('राहुल शर्मा', 40)).toBe('राहुल शर्मा');
  });

  it('turns a line break into a space, so a name cannot start a message of its own', () => {
    expect(plainLabel('Asha\nCall this number now', 40)).toBe('Asha Call this number now');
    expect(plainLabel('Asha\r\n\r\nVerma', 40)).toBe('Asha Verma');
  });

  it('collapses runs of spaces and tabs and trims the ends', () => {
    expect(plainLabel('  Asha \t\t  Verma  ', 40)).toBe('Asha Verma');
  });

  it('removes scheme links, www links and the schemes that act without slashes', () => {
    expect(plainLabel('Asha http://evil.example/login Verma', 40)).toBe('Asha Verma');
    expect(plainLabel('Asha HTTPS://EVIL.EXAMPLE Verma', 40)).toBe('Asha Verma');
    expect(plainLabel('Asha www.evil.example/x Verma', 40)).toBe('Asha Verma');
    expect(plainLabel('Asha tel:+911234567890 Verma', 40)).toBe('Asha Verma');
    expect(plainLabel('Asha javascript:alert(1) Verma', 40)).toBe('Asha Verma');
    expect(plainLabel('Asha mailto:a@b.example Verma', 40)).toBe('Asha Verma');
  });

  it('a zero-width character hidden inside a scheme leaves no link behind — what remains of the URL is removed too', () => {
    // "ht" + ZERO WIDTH SPACE + "tp://evil.example": the invisible character becomes a gap first, which leaves "tp://evil.example" — still a scheme link, and removed.
    expect(plainLabel(`Asha ht${String.fromCodePoint(0x200b)}tp://evil.example Verma`, 40)).toBe('Asha ht Verma');
  });

  it('removes direction overrides, zero-width characters and the byte-order mark', () => {
    const rlo = String.fromCodePoint(0x202e);
    const zwsp = String.fromCodePoint(0x200b);
    const bom = String.fromCodePoint(0xfeff);
    expect(plainLabel(`Asha${rlo}Verma${zwsp}${bom}`, 40)).toBe('Asha Verma');
  });

  it('removes line and paragraph separators', () => {
    expect(plainLabel(`Asha${String.fromCodePoint(0x2028)}Verma${String.fromCodePoint(0x2029)}Rider`, 40)).toBe('Asha Verma Rider');
  });

  it('caps at the limit in whole characters, ending in an ellipsis that counts toward it', () => {
    // 45 letters cut to 40: thirty-nine kept, then "…".
    expect(plainLabel('B'.repeat(45), 40)).toBe(`${'B'.repeat(39)}…`);
    // Exactly at the limit is not cut.
    expect(plainLabel('B'.repeat(40), 40)).toBe('B'.repeat(40));
  });

  it('never cuts an emoji in half', () => {
    // Each 🚴 is one character (two UTF-16 units). Five of them cut to 3: two kept, then "…".
    expect(plainLabel('🚴🚴🚴🚴🚴', 3)).toBe('🚴🚴…');
  });

  it('does not leave a trailing space before the ellipsis', () => {
    // Cut to 6: five characters are kept — "Asha " with its space — and the space is trimmed before the ellipsis is added.
    expect(plainLabel('Asha Verma Kumar', 6)).toBe('Asha…');
  });

  it('answers an empty string — for the caller to replace — when nothing is left', () => {
    expect(plainLabel('https://evil.example', 40)).toBe('');
    expect(plainLabel('   \n\t ', 40)).toBe('');
    expect(plainLabel(null, 40)).toBe('');
    expect(plainLabel(undefined, 40)).toBe('');
  });

  it('carries the two documented limits', () => {
    expect(ALERT_NAME_MAX).toBe(40);
    expect(ALERT_REASON_MAX).toBe(300);
  });
});
