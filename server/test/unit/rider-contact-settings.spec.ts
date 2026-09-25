import {
  normaliseRiderPhone,
  normaliseRiderSetting,
  normaliseUpiId,
  riderSettingRefusal,
  RIDER_SETTING_KEYS,
} from '../../src/rider/rider-contact-settings';

/**
 * The three rider settings an admin types (`rider.supportPhone`,
 * `rider.emergencyPhone`, `rider.companyUpiId`). What is stored is what a
 * rider's phone will dial or pay, so a typo that is stored is a rider
 * calling nobody in an emergency or paying somebody else's account.
 */
describe('normaliseRiderPhone', () => {
  it('cleans the way people type a number — spaces, hyphens and brackets come out, the plus stays', () => {
    expect(normaliseRiderPhone('+91 98765 43210')).toBe('+919876543210');
    expect(normaliseRiderPhone('+91-98765-43210')).toBe('+919876543210');
    expect(normaliseRiderPhone('(+91) 98765 43210')).toBe('+919876543210');
    expect(normaliseRiderPhone(' +911800123456 ')).toBe('+911800123456');
  });

  it('blank is "not set", and is a value — it is how a number is taken down', () => {
    expect(normaliseRiderPhone('')).toBe('');
    expect(normaliseRiderPhone('   ')).toBe('');
  });

  it('accepts 8 to 15 digits after the plus, and nothing outside that', () => {
    expect(normaliseRiderPhone('+12345678')).toBe('+12345678'); // 8 digits
    expect(normaliseRiderPhone('+123456789012345')).toBe('+123456789012345'); // 15 digits
    expect(normaliseRiderPhone('+1234567')).toBeNull(); // 7
    expect(normaliseRiderPhone('+1234567890123456')).toBeNull(); // 16
  });

  it.each(['9876543210', '09876543210', '+0123456789', '+91abc45678', '++919876543210', '+91 98765 4321O', '112'])(
    'refuses %s — no plus, a leading zero country code, letters or a doubled plus is not a number a phone can place from anywhere',
    (input) => {
      expect(normaliseRiderPhone(input)).toBeNull();
    },
  );
});

describe('normaliseUpiId', () => {
  it.each([
    ['hk@okhdfcbank', 'hk@okhdfcbank'],
    [' homekrafted@ybl ', 'homekrafted@ybl'],
    ['9876543210@paytm', '9876543210@paytm'],
    ['tics.foodworks-1@axl', 'tics.foodworks-1@axl'],
  ])('accepts %j as %j', (input, stored) => {
    expect(normaliseUpiId(input)).toBe(stored);
  });

  it('blank is "not set"', () => {
    expect(normaliseUpiId('')).toBe('');
    expect(normaliseUpiId('  ')).toBe('');
  });

  it.each(['hk@', '@ybl', 'hk ybl', 'a@ybl', 'hk@1bank', 'hk@@ybl', 'hk@ybl.com', 'two words@ybl', 'hk@y'])(
    'refuses %j — not the shape of name@bank',
    (input) => {
      expect(normaliseUpiId(input)).toBeNull();
    },
  );
});

describe('normaliseRiderSetting / riderSettingRefusal', () => {
  it('routes the UPI key to the UPI rule and both phone keys to the phone rule', () => {
    expect(normaliseRiderSetting('rider.companyUpiId', 'hk@ybl')).toBe('hk@ybl');
    expect(normaliseRiderSetting('rider.companyUpiId', '+911800123456')).toBeNull();
    expect(normaliseRiderSetting('rider.supportPhone', '+911800123456')).toBe('+911800123456');
    expect(normaliseRiderSetting('rider.emergencyPhone', 'hk@ybl')).toBeNull();
  });

  it('every key has a refusal that says what a good value looks like and that blank removes it', () => {
    for (const key of RIDER_SETTING_KEYS) {
      const sentence = riderSettingRefusal(key);
      expect(sentence).toMatch(/blank/i);
      expect(sentence.length).toBeGreaterThan(30);
    }
    expect(riderSettingRefusal('rider.emergencyPhone')).toMatch(/112/);
  });
});
