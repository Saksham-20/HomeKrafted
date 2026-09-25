import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GIG_REGISTRY_COLUMNS,
  alreadyReportedSentence,
  GigRegistryRider,
  buildGigRegistryCsv,
  istDate,
  nationalPhone,
  parseRegistryRange,
  registryEvents,
} from '../../src/admin/riders/gig-registry';

/**
 * R4 — the gig-worker registry export. Every instant and row below is
 * worked out by hand. IST is UTC+5:30, so 00:00 IST on a date is 18:30 UTC
 * on the day before it.
 */

/** RFC-4180-ish reader for the export's own output: every cell quoted, `""` for a quote, CRLF between lines. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else cell += ch;
  }
  return rows;
}

const blank: GigRegistryRider = {
  id: 'rider-X',
  fullName: 'Rider X',
  dateOfBirth: new Date('1999-05-17T00:00:00.000Z'),
  gender: 'female',
  phone: '+919876543210',
  aadhaarLast4: '4321',
  vehicleType: 'scooter',
  vehicleNumber: 'CH01AB1234',
  zoneName: 'Sector 34',
  approvedAt: null,
  exitedAt: null,
  govRegisteredAt: null,
};
const rider = (over: Partial<GigRegistryRider>): GigRegistryRider => ({ ...blank, ...over });

describe('GIG_REGISTRY_COLUMNS', () => {
  it('is exactly the twelve columns the contract lists, in order', () => {
    expect([...GIG_REGISTRY_COLUMNS]).toEqual([
      'event_type',
      'event_date',
      'rider_id',
      'full_name',
      'date_of_birth',
      'gender',
      'phone',
      'aadhaar_last4',
      'vehicle_type',
      'vehicle_number',
      'zone',
      'reported_on',
    ]);
  });

  it('is marked in code as needing verification against the portal’s own upload template', () => {
    const source = readFileSync(join(__dirname, '..', '..', 'src', 'admin', 'riders', 'gig-registry.ts'), 'utf8');
    expect(source).toContain("// VERIFY AGAINST THE GOVERNMENT PORTAL'S UPLOAD TEMPLATE");
  });
});

describe('istDate', () => {
  it('reads the Indian calendar day, not the UTC one', () => {
    // 2026-08-31T19:00:00Z is 2026-09-01 00:30 IST.
    expect(istDate(new Date('2026-08-31T19:00:00.000Z'))).toBe('2026-09-01');
  });

  it('holds the last second of an IST day', () => {
    // 2026-08-31T18:29:59Z is 2026-08-31 23:59:59 IST.
    expect(istDate(new Date('2026-08-31T18:29:59.000Z'))).toBe('2026-08-31');
  });

  it('rolls over at 00:00 IST exactly', () => {
    expect(istDate(new Date('2026-08-31T18:30:00.000Z'))).toBe('2026-09-01');
  });
});

describe('alreadyReportedSentence', () => {
  it('names the Indian day of the stamp — 00:30 IST on the 26th is the 26th, though UTC still says the 25th', () => {
    // 2026-09-25T19:00:00Z is 2026-09-26 00:30 IST. A contract run at that hour read "2026-09-25" here.
    expect(alreadyReportedSentence(new Date('2026-09-25T19:00:00.000Z'))).toBe(
      'This rider was already marked as reported on 2026-09-26.',
    );
  });

  it('is the same day the registry file prints for the stamp', () => {
    const at = new Date('2026-09-25T19:00:00.000Z');
    expect(alreadyReportedSentence(at)).toContain(istDate(at));
  });
});

describe('parseRegistryRange', () => {
  it('turns from/to into IST instants — from at 00:00 IST, to covering its whole day', () => {
    const range = parseRegistryRange('2026-09-01', '2026-09-30');
    expect(range).not.toHaveProperty('error');
    if ('error' in range) return;
    expect(range.start.toISOString()).toBe('2026-08-31T18:30:00.000Z');
    // 2026-09-30 00:00 IST is 2026-09-29T18:30Z; plus one day is the exclusive bound.
    expect(range.endExclusive.toISOString()).toBe('2026-09-30T18:30:00.000Z');
    expect(range.fromDay).toBe('2026-09-01');
    expect(range.toDay).toBe('2026-09-30');
  });

  it('accepts a single-day range', () => {
    const range = parseRegistryRange('2026-09-10', '2026-09-10');
    expect('error' in range).toBe(false);
  });

  it.each([
    [undefined, '2026-09-30'],
    ['2026-09-01', undefined],
    ['', ''],
    [null, null],
  ])('asks for both dates when they are %s / %s', (from, to) => {
    const range = parseRegistryRange(from, to);
    expect(range).toEqual({ error: 'Send both from and to as dates, like from=2026-09-01&to=2026-09-30.' });
  });

  it.each([
    ['2026-9-1', '2026-09-30'],
    ['01-09-2026', '2026-09-30'],
    ['2026-02-31', '2026-03-05'],
    ['2026-13-01', '2026-13-02'],
    ['not a date', '2026-09-30'],
  ])('refuses %s → %s as not real YYYY-MM-DD dates', (from, to) => {
    expect(parseRegistryRange(from, to)).toEqual({
      error: 'from and to must be real calendar dates written YYYY-MM-DD, like 2026-09-30.',
    });
  });

  it('refuses a range that ends before it starts', () => {
    expect(parseRegistryRange('2026-09-30', '2026-09-01')).toEqual({ error: 'from must be on or before to.' });
  });
});

describe('nationalPhone', () => {
  it('turns +91 and ten digits into the ten digits — a leading + would be quote-prefixed by the formula guard into a wrong number', () => {
    expect(nationalPhone('+919876543210')).toBe('9876543210');
  });

  it('passes another country’s number through without its +', () => {
    expect(nationalPhone('+14155550123')).toBe('14155550123');
  });

  it('is blank for no number', () => {
    expect(nationalPhone(null)).toBe('');
  });
});

describe('registryEvents and buildGigRegistryCsv — range 2026-09-01 to 2026-09-30', () => {
  const range = parseRegistryRange('2026-09-01', '2026-09-30');
  if ('error' in range) throw new Error('fixture range is invalid');

  // A: onboarded 2026-09-10 15:30 IST. Its name is a spreadsheet formula.
  const a = rider({ id: 'rider-A', fullName: '=HYPERLINK("http://evil")', approvedAt: new Date('2026-09-10T10:00:00.000Z') });
  // B: one second before the range starts (2026-08-31 23:59:59 IST) — out.
  const b = rider({ id: 'rider-B', approvedAt: new Date('2026-08-31T18:29:59.000Z') });
  // C: the first instant of the range (2026-09-01 00:00:00 IST) — in.
  const c = rider({ id: 'rider-C', approvedAt: new Date('2026-08-31T18:30:00.000Z') });
  // D: the last second of the range (2026-09-30 23:59:59 IST) — in. Reported 2026-09-21 01:30 IST, which is still 2026-09-20 in UTC.
  const d = rider({
    id: 'rider-D',
    approvedAt: new Date('2026-09-30T18:29:59.000Z'),
    govRegisteredAt: new Date('2026-09-20T20:00:00.000Z'),
  });
  // E: the first instant after the range (2026-10-01 00:00 IST) — out.
  const e = rider({ id: 'rider-E', approvedAt: new Date('2026-09-30T18:30:00.000Z') });
  // F: joined long ago, left on 2026-09-15 10:30 IST — an exit row only.
  const f = rider({ id: 'rider-F', approvedAt: new Date('2026-08-01T05:00:00.000Z'), exitedAt: new Date('2026-09-15T05:00:00.000Z') });
  // G: joined and left the same IST day (08:30 and 20:30) — both rows, onboarding first.
  const g = rider({
    id: 'rider-G',
    approvedAt: new Date('2026-09-05T03:00:00.000Z'),
    exitedAt: new Date('2026-09-05T15:00:00.000Z'),
  });
  // H: never approved — appears nowhere.
  const h = rider({ id: 'rider-H' });

  const everyone = [h, g, f, e, d, c, b, a]; // deliberately not in output order

  it('emits one event per onboarding in range and one per exit in range, and nothing outside it', () => {
    const events = registryEvents(everyone, range).map((event) => `${event.date} ${event.type} ${event.rider.id}`);
    expect(events).toEqual([
      '2026-09-01 onboard rider-C',
      '2026-09-05 onboard rider-G',
      '2026-09-05 exit rider-G',
      '2026-09-10 onboard rider-A',
      '2026-09-15 exit rider-F',
      '2026-09-30 onboard rider-D',
    ]);
  });

  it('starts with the header row and nothing else — no comment line, no byte-order mark', () => {
    const { csv } = buildGigRegistryCsv(everyone, range);
    expect(csv.charCodeAt(0)).not.toBe(0xfeff);
    const firstLine = csv.split('\r\n')[0];
    expect(firstLine).toBe(
      '"event_type","event_date","rider_id","full_name","date_of_birth","gender","phone","aadhaar_last4","vehicle_type","vehicle_number","zone","reported_on"',
    );
  });

  it('counts six rows for the six events and ends with a CRLF', () => {
    const { csv, rowCount } = buildGigRegistryCsv(everyone, range);
    expect(rowCount).toBe(6);
    expect(parseCsv(csv)).toHaveLength(7); // header + six
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('writes a rider’s row in column order, with the phone as ten digits and the DOB as a date', () => {
    const { csv } = buildGigRegistryCsv([c], range);
    expect(parseCsv(csv)[1]).toEqual([
      'onboard',
      '2026-09-01',
      'rider-C',
      'Rider X',
      '1999-05-17',
      'female',
      '9876543210',
      '4321',
      'scooter',
      'CH01AB1234',
      'Sector 34',
      '',
    ]);
  });

  it('gives reported_on as the IST date the rider was marked reported (2026-09-21, not the UTC 2026-09-20)', () => {
    const { csv } = buildGigRegistryCsv([d], range);
    expect(parseCsv(csv)[1][11]).toBe('2026-09-21');
  });

  it('neutralises a name that is a spreadsheet formula, and doubles its quotes', () => {
    const { csv } = buildGigRegistryCsv([a], range);
    // The cell is quoted, a single quote goes in front of the `=`, and each
    // inner `"` is doubled.
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(parseCsv(csv)[1][3]).toBe(`'=HYPERLINK("http://evil")`);
    expect(parseCsv(csv)[1][3].startsWith('=')).toBe(false);
  });

  it('leaves missing values blank rather than writing "null" or "undefined"', () => {
    const { csv } = buildGigRegistryCsv(
      [rider({ id: 'rider-N', approvedAt: new Date('2026-09-10T10:00:00.000Z'), fullName: null, dateOfBirth: null, gender: null, phone: null, aadhaarLast4: null, vehicleType: null, vehicleNumber: null, zoneName: null })],
      range,
    );
    expect(parseCsv(csv)[1]).toEqual(['onboard', '2026-09-10', 'rider-N', '', '', '', '', '', '', '', '', '']);
    expect(csv).not.toMatch(/null|undefined/);
  });

  it('is just the header, and a zero count, for an empty range', () => {
    const { csv, rowCount } = buildGigRegistryCsv([h, b, e], range);
    expect(rowCount).toBe(0);
    expect(parseCsv(csv)).toHaveLength(1);
  });

  it('is stable — two runs over the same riders in a different order give the same file', () => {
    const one = buildGigRegistryCsv(everyone, range).csv;
    const two = buildGigRegistryCsv([...everyone].reverse(), range).csv;
    expect(one).toBe(two);
  });
});
