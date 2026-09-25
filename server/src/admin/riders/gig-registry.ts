import { toCsv } from '../exports.service';

/**
 * The gig-worker registry export's pure rules (R4): which riders and events
 * fall in a date range, and the rows and file they become.
 *
 * Nothing here reads the clock or the database. The service reads the
 * riders; this decides what the export says about them, so the tests can
 * compute every expected row by hand.
 *
 * **What the file is for.** The Social Security (Central) Rules ask a
 * platform to report the gig workers it onboards and the ones who leave
 * (docs/RIDER-APP.md §1). An operator downloads this CSV, uploads it to the
 * government portal by hand, and then records that they did
 * (`POST /admin/riders/:id/gov-registered`). It is a **hand-off file**, not
 * an integration: nothing here talks to any registry.
 */

/**
 * The columns, in order. **VERIFY AGAINST THE GOVERNMENT PORTAL'S UPLOAD
 * TEMPLATE before this file is uploaded for the first time.** The set
 * below is the fields the portal is known to ask for (name, date of
 * birth, gender, phone, Aadhaar, vehicle, place of work) arranged as an
 * event log; the portal's own template may name, order, or format them
 * differently, and nobody has yet held that template. It is a one-line
 * change here (and in `gig-registry.spec.ts`), not a redesign — which is
 * why the header row is the first thing the spec pins.
 */
// VERIFY AGAINST THE GOVERNMENT PORTAL'S UPLOAD TEMPLATE — see the note above.
export const GIG_REGISTRY_COLUMNS = [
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
] as const;

/** Set to `false` once a person has checked `GIG_REGISTRY_COLUMNS` against the portal's real template. Nothing reads it; it is here so the claim is greppable. */
export const GIG_REGISTRY_COLUMNS_VERIFIED_AGAINST_PORTAL = false;

export type GigEventType = 'onboard' | 'exit';

/** What the export reads of one rider — narrow on purpose (no bank, no address, no documents). */
export interface GigRegistryRider {
  id: string;
  fullName: string | null;
  dateOfBirth: Date | null;
  gender: string | null;
  /** The account's sign-in number, E.164 as stored. */
  phone: string | null;
  aadhaarLast4: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
  zoneName: string | null;
  approvedAt: Date | null;
  exitedAt: Date | null;
  govRegisteredAt: Date | null;
}

/** India Standard Time, minutes east of UTC. No DST — a constant is exact. Same constant as `dashboard.service.ts`. */
const IST_OFFSET_MINUTES = 330;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The calendar date (`YYYY-MM-DD`) an instant falls on in India. An onboarding at 01:00 IST is that day's, not the previous UTC day's. */
export function istDate(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** The UTC instant of 00:00 IST on `YYYY-MM-DD`, or `null` for anything that is not a real calendar date. */
function istMidnight(day: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utcMidnight = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(utcMidnight.getTime())) return null;
  // Round-trip, so 2026-02-31 (which `Date` rolls into March) is refused.
  if (utcMidnight.toISOString().slice(0, 10) !== day) return null;
  return new Date(utcMidnight.getTime() - IST_OFFSET_MINUTES * 60_000);
}

export interface RegistryRange {
  fromDay: string;
  toDay: string;
  /** Inclusive lower bound: 00:00 IST on `fromDay`. */
  start: Date;
  /** Exclusive upper bound: 00:00 IST the day **after** `toDay`, so `to` covers its whole day. */
  endExclusive: Date;
}

/**
 * `from`/`to` (`YYYY-MM-DD`, both required, both inclusive) → the instants
 * they bound, in IST. An error is a sentence that says what to send.
 */
export function parseRegistryRange(from: unknown, to: unknown): RegistryRange | { error: string } {
  if (typeof from !== 'string' || typeof to !== 'string' || !from || !to) {
    return { error: 'Send both from and to as dates, like from=2026-09-01&to=2026-09-30.' };
  }
  const start = istMidnight(from);
  const toStart = istMidnight(to);
  if (!start || !toStart) {
    return { error: 'from and to must be real calendar dates written YYYY-MM-DD, like 2026-09-30.' };
  }
  if (start.getTime() > toStart.getTime()) {
    return { error: 'from must be on or before to.' };
  }
  return { fromDay: from, toDay: to, start, endExclusive: new Date(toStart.getTime() + DAY_MS) };
}

/**
 * The registry wants an Indian mobile number as ten digits. Stored numbers
 * are E.164 (`+919876543210`); a leading `+` would also be read as a
 * spreadsheet formula and quote-prefixed by the CSV guard, which is a
 * wrong number in a government upload. A number that is not `+91` plus ten
 * digits is passed through minus its `+` rather than guessed at.
 */
export function nationalPhone(phone: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/[^\d+]/g, '');
  if (/^\+91\d{10}$/.test(digits)) return digits.slice(3);
  return digits.replace(/^\+/, '');
}

const inRange = (instant: Date | null, range: RegistryRange): instant is Date =>
  instant !== null && instant.getTime() >= range.start.getTime() && instant.getTime() < range.endExclusive.getTime();

interface RegistryEvent {
  type: GigEventType;
  date: string;
  rider: GigRegistryRider;
}

/**
 * One event per onboarding (`approvedAt` in range) and one per exit
 * (`exitedAt` in range) — a rider who joined and left inside the window
 * appears twice, which is what the registry's two notifications are.
 * Ordered by date, then onboarding before exit on the same day (you cannot
 * leave before you joined), then rider id, so the file is stable between
 * two downloads.
 */
export function registryEvents(riders: GigRegistryRider[], range: RegistryRange): RegistryEvent[] {
  const events: RegistryEvent[] = [];
  for (const rider of riders) {
    if (inRange(rider.approvedAt, range)) events.push({ type: 'onboard', date: istDate(rider.approvedAt), rider });
    if (inRange(rider.exitedAt, range)) events.push({ type: 'exit', date: istDate(rider.exitedAt), rider });
  }
  const rank = (type: GigEventType) => (type === 'onboard' ? 0 : 1);
  return events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || rank(a.type) - rank(b.type) || a.rider.id.localeCompare(b.rider.id),
  );
}

/** One row, in `GIG_REGISTRY_COLUMNS` order. Values are raw — `toCsv` quotes them and neutralises spreadsheet formulas. */
export function registryRow(event: RegistryEvent): string[] {
  const { rider } = event;
  return [
    event.type,
    event.date,
    rider.id,
    rider.fullName ?? '',
    rider.dateOfBirth ? rider.dateOfBirth.toISOString().slice(0, 10) : '',
    rider.gender ?? '',
    nationalPhone(rider.phone),
    rider.aadhaarLast4 ?? '',
    rider.vehicleType ?? '',
    rider.vehicleNumber ?? '',
    rider.zoneName ?? '',
    rider.govRegisteredAt ? istDate(rider.govRegisteredAt) : '',
  ];
}

/**
 * The 409 sentence for a rider already marked as reported. The date is the
 * **Indian** calendar day the stamp was made — the same day the registry file
 * prints for it — not the UTC one: between 00:00 and 05:30 IST the two differ,
 * and an admin who marked a rider a minute ago read "reported on" yesterday.
 */
export function alreadyReportedSentence(reportedAt: Date): string {
  return `This rider was already marked as reported on ${istDate(reportedAt)}.`;
}

/**
 * The whole file. The first line is the header row and **nothing else** —
 * no comment, no BOM: a portal's importer reads line one as column names,
 * and a byte-order mark would arrive glued to `event_type`. `toCsv`
 * (`../exports.service`) is the one place quoting and the formula-injection
 * guard live, so a rider whose name is `=HYPERLINK(...)` is neutralised here
 * exactly as it is in every other export.
 */
export function buildGigRegistryCsv(riders: GigRegistryRider[], range: RegistryRange): { csv: string; rowCount: number } {
  const rows = registryEvents(riders, range).map(registryRow);
  return { csv: toCsv([...GIG_REGISTRY_COLUMNS], rows), rowCount: rows.length };
}
