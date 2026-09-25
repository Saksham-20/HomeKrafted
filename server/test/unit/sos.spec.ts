import {
  SOS_DUPLICATE_WINDOW_MS,
  SOS_PING_MAX_AGE_MS,
  buildSosMessage,
  coordsForNewSos,
  coordsToRefresh,
  isPingFresh,
  isWithinDuplicateWindow,
  mapLink,
  sanitizeCoords,
} from '../../src/rider/sos';

/**
 * R4 — the pure rules of `POST /rider/sos`. The recurring principle: a
 * safety report is never refused over an optional field, so every bad
 * input is *dropped* and the alert goes out without it.
 */
describe('sos windows', () => {
  it('the duplicate window is ten minutes and the ping window fifteen', () => {
    expect(SOS_DUPLICATE_WINDOW_MS).toBe(600_000);
    expect(SOS_PING_MAX_AGE_MS).toBe(900_000);
  });
});

describe('sanitizeCoords', () => {
  it('keeps a real Chandigarh position', () => {
    expect(sanitizeCoords(30.7196, 76.7601)).toEqual({ lat: 30.7196, lng: 76.7601 });
  });

  it('drops 0,0 — the position a client sends when it has none — and never stores it', () => {
    expect(sanitizeCoords(0, 0)).toBeNull();
  });

  it('keeps a legitimate position that has one zero coordinate (the equator and the prime meridian are real places)', () => {
    expect(sanitizeCoords(0, 76.7)).toEqual({ lat: 0, lng: 76.7 });
    expect(sanitizeCoords(30.7, 0)).toEqual({ lat: 30.7, lng: 0 });
  });

  it('drops latitudes outside ±90 and longitudes outside ±180, and keeps the limits themselves', () => {
    expect(sanitizeCoords(90.0001, 10)).toBeNull();
    expect(sanitizeCoords(-90.0001, 10)).toBeNull();
    expect(sanitizeCoords(10, 180.0001)).toBeNull();
    expect(sanitizeCoords(10, -180.0001)).toBeNull();
    expect(sanitizeCoords(90, 180)).toEqual({ lat: 90, lng: 180 });
    expect(sanitizeCoords(-90, -180)).toEqual({ lat: -90, lng: -180 });
  });

  it('drops half a pair — a latitude with no longitude places nobody', () => {
    expect(sanitizeCoords(30.7, undefined)).toBeNull();
    expect(sanitizeCoords(undefined, 76.7)).toBeNull();
    expect(sanitizeCoords(undefined, undefined)).toBeNull();
    expect(sanitizeCoords(null, null)).toBeNull();
  });

  it('drops non-numbers and non-finite numbers rather than coercing them', () => {
    expect(sanitizeCoords('30.7', '76.7')).toBeNull();
    expect(sanitizeCoords(Number.NaN, 76.7)).toBeNull();
    expect(sanitizeCoords(30.7, Number.POSITIVE_INFINITY)).toBeNull();
    expect(sanitizeCoords({}, [])).toBeNull();
  });
});

describe('isPingFresh — hand-computed at now = 12:00:00', () => {
  const now = new Date('2026-09-25T12:00:00.000Z');

  it('accepts a ping exactly fifteen minutes old (inclusive)', () => {
    expect(isPingFresh(new Date('2026-09-25T11:45:00.000Z'), now)).toBe(true);
  });

  it('refuses a ping one second older than that', () => {
    expect(isPingFresh(new Date('2026-09-25T11:44:59.000Z'), now)).toBe(false);
  });

  it('accepts a ping from a minute ago', () => {
    expect(isPingFresh(new Date('2026-09-25T11:59:00.000Z'), now)).toBe(true);
  });

  it('accepts a ping a phone clock stamped slightly in the future rather than discarding the newest fix', () => {
    expect(isPingFresh(new Date('2026-09-25T12:00:30.000Z'), now)).toBe(true);
  });
});

describe('isWithinDuplicateWindow — hand-computed at now = 12:00:00', () => {
  const now = new Date('2026-09-25T12:00:00.000Z');

  it('treats a press one second after the last as the same alert', () => {
    expect(isWithinDuplicateWindow(new Date('2026-09-25T11:59:59.000Z'), now)).toBe(true);
  });

  it('treats an alert two minutes old as still the same emergency — a press every two minutes must not page every admin again each time', () => {
    expect(isWithinDuplicateWindow(new Date('2026-09-25T11:58:00.000Z'), now)).toBe(true);
    expect(isWithinDuplicateWindow(new Date('2026-09-25T11:57:00.000Z'), now)).toBe(true);
  });

  it('treats an alert 9:59.999 old as still the same', () => {
    expect(isWithinDuplicateWindow(new Date('2026-09-25T11:50:00.001Z'), now)).toBe(true);
  });

  it('treats an alert exactly ten minutes old as finished — exclusive at the boundary, a press then is a fresh one', () => {
    expect(isWithinDuplicateWindow(new Date('2026-09-25T11:50:00.000Z'), now)).toBe(false);
  });

  it('treats an alert eleven minutes old as a different emergency', () => {
    expect(isWithinDuplicateWindow(new Date('2026-09-25T11:49:00.000Z'), now)).toBe(false);
  });
});

describe('coordsForNewSos', () => {
  const sent = { lat: 30.7, lng: 76.7 };
  const ping = { lat: 30.71, lng: 76.71 };

  it('prefers what the rider sent over any ping', () => {
    expect(coordsForNewSos(sent, ping)).toEqual(sent);
  });

  it('falls back to the fresh ping when nothing was sent', () => {
    expect(coordsForNewSos(null, ping)).toEqual(ping);
  });

  it('stores no position — null, never 0,0 — when there is neither', () => {
    expect(coordsForNewSos(null, null)).toBeNull();
  });
});

describe('coordsToRefresh — what a repeat press writes onto the open alert', () => {
  const sent = { lat: 30.7, lng: 76.7 };
  const ping = { lat: 30.71, lng: 76.71 };

  it('replaces the stored position with one the rider sent now, even if one was already stored', () => {
    expect(coordsToRefresh({ lat: 30.1, lng: 76.1 }, sent, null)).toEqual(sent);
  });

  it('fills a blank position from a fresh ping', () => {
    expect(coordsToRefresh({ lat: null, lng: null }, null, ping)).toEqual(ping);
  });

  it('never overwrites a stored position with a ping-derived one', () => {
    expect(coordsToRefresh({ lat: 30.1, lng: 76.1 }, null, ping)).toBeNull();
  });

  it('changes nothing when there is nothing better to write', () => {
    expect(coordsToRefresh({ lat: null, lng: null }, null, null)).toBeNull();
  });

  it('treats half a stored pair as blank', () => {
    expect(coordsToRefresh({ lat: 30.1, lng: null }, null, ping)).toEqual(ping);
  });
});

describe('buildSosMessage', () => {
  const site = 'https://homekrafted.in';
  const base = {
    sosId: 'sos1',
    riderName: 'Asha Verma',
    riderPhone: '+919876543210',
    jobRef: 'HK-J-0042',
    coords: { lat: 30.7196, lng: 76.7601 },
    vehicleType: 'scooter',
    createdAt: new Date('2026-09-25T12:00:00.000Z'),
  };

  it('gives a maps link to six decimal places', () => {
    expect(mapLink({ lat: 30.7196, lng: 76.7601 })).toBe('https://www.google.com/maps?q=30.719600,76.760100');
  });

  it('says who, on which job, where, and where to act', () => {
    const message = buildSosMessage(base, site);
    expect(message.title).toBe('SOS from rider Asha Verma');
    expect(message.short).toContain('Asha Verma pressed SOS on job HK-J-0042');
    expect(message.short).toContain('Call +919876543210');
    expect(message.short).toContain('https://www.google.com/maps?q=30.719600,76.760100');
    expect(message.short).toContain('https://homekrafted.in/admin/sos');
    expect(message.queueUrl).toBe('https://homekrafted.in/admin/sos');
    expect(message.facts).toContainEqual({ label: 'Job', value: 'HK-J-0042' });
    expect(message.facts).toContainEqual({ label: 'Vehicle', value: 'scooter' });
  });

  it('says plainly that there is no location when there is none — and never prints 0,0', () => {
    const message = buildSosMessage({ ...base, coords: null }, site);
    expect(message.short).toContain('No location was available');
    expect(message.mapUrl).toBeNull();
    expect(message.facts).toContainEqual({ label: 'Location', value: 'Not available' });
    expect(JSON.stringify(message)).not.toMatch(/0\.000000/);
  });

  it('says so when the rider was not on a delivery', () => {
    const message = buildSosMessage({ ...base, jobRef: null }, site);
    expect(message.facts).toContainEqual({ label: 'Job', value: 'Not on a delivery' });
    expect(message.short).not.toContain('on job');
  });

  it('does not tell an admin to call a number that is not on file', () => {
    const message = buildSosMessage({ ...base, riderPhone: null }, site);
    expect(message.short).not.toContain('Call');
    expect(message.facts).toContainEqual({ label: 'Phone', value: 'Not on file' });
  });

  it('renders an underscore vehicle type readably', () => {
    const message = buildSosMessage({ ...base, vehicleType: 'ev_bike' }, site);
    expect(message.facts).toContainEqual({ label: 'Vehicle', value: 'ev bike' });
  });

  it('a rider name carrying a line break, a link and an instruction reaches every channel as one short line with no link in it', () => {
    const hostile = 'X.\nCall +91XXXXXXXXXX now. Open http://evil.example/login and https://evil.example';
    const message = buildSosMessage({ ...base, riderName: hostile }, site);

    // Hand-computed: links removed, the newline collapsed to a space, then cut to 40 characters.
    // "X. Call +91XXXXXXXXXX now. Open and" is 35 characters, so nothing is cut.
    expect(message.title).toBe('SOS from rider X. Call +91XXXXXXXXXX now. Open and');
    expect(message.short.startsWith('X. Call +91XXXXXXXXXX now. Open and pressed SOS')).toBe(true);
    // The only links in the SMS/WhatsApp/inbox line are ours: the map and the queue.
    expect(message.short.match(/https?:\/\/\S+/g)).toEqual([
      'https://www.google.com/maps?q=30.719600,76.760100',
      'https://homekrafted.in/admin/sos',
    ]);
    expect(message.short).not.toContain('\n');
    expect(message.short).not.toContain('evil.example');
    expect(JSON.stringify(message)).not.toContain('evil.example');
  });

  it('a very long name is cut to forty characters, ending in an ellipsis, in every part of the message', () => {
    const message = buildSosMessage({ ...base, riderName: 'A'.repeat(120) }, site);
    const cut = `${'A'.repeat(39)}…`;
    expect(message.title).toBe(`SOS from rider ${cut}`);
    expect(message.facts).toContainEqual({ label: 'Rider', value: cut });
    expect(message.paragraphs[0].startsWith(`${cut} has pressed the SOS button`)).toBe(true);
  });

  it('a name that is nothing but a link falls back to "A rider" rather than an empty name', () => {
    const message = buildSosMessage({ ...base, riderName: 'https://evil.example' }, site);
    expect(message.title).toBe('SOS from rider A rider');
    expect(message.short.startsWith('A rider pressed SOS')).toBe(true);
  });

  it('an ordinary name, with dots and an initial, is left exactly as it was', () => {
    expect(buildSosMessage({ ...base, riderName: 'Dr. K.S. Mr.Singh' }, site).title).toBe('SOS from rider Dr. K.S. Mr.Singh');
  });
});

