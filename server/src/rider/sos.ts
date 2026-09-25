/**
 * The pure rules of `POST /rider/sos` (R4, docs/RIDER-APP.md §2.5) — what
 * counts as a usable position, what counts as the same alert pressed
 * twice, and the words an admin is woken with.
 *
 * Nothing here reads the clock or the database: every function takes
 * `now` (the M12 rule), so `sos.spec.ts` computes its expected values by
 * hand and the service is left with only the I/O.
 *
 * **The principle underneath all of it: a safety report is never refused
 * over an optional field.** A bad coordinate, a job id that is not this
 * rider's, a body with half a position — each is *dropped*, and the alert
 * goes out without it. An SOS raised with the wrong optional detail is
 * still an SOS; one refused with a 400 is a rider standing in the road
 * reading an error message.
 */

import { ALERT_NAME_MAX, plainLabel } from './notification-text';

/**
 * A second press while this rider's earlier alert is still `open` and no
 * older than this is the same emergency, not a new one: it refreshes the
 * position and tells nobody again.
 *
 * Ten minutes, not two. At two, a press every two minutes (a nervous rider,
 * a stuck button, a buggy or hostile client — the route is open to a rider
 * in any status) paged every admin who holds `riders` on email, SMS and
 * WhatsApp thirty times an hour. Ten still re-pages a rider whose alert has
 * sat unacknowledged for a real while — and an alert an admin has
 * acknowledged never absorbs a press at all: that is a new emergency.
 */
export const SOS_DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

/**
 * How old an open alert must be before a **repeat press** may check whether
 * its first press ever told anybody, and re-tell the admins if not.
 *
 * Not zero, because the first press's notification is sent *after* its row
 * commits: a rider double-tapping lands a second press in that gap, finds
 * the row but not yet the inbox rows the first press is about to write, and
 * would page every admin twice — the very thing the duplicate window exists
 * to stop. Fifteen seconds is far longer than that gap (an in-app write) and
 * far shorter than the ten minutes a silent alert used to be swallowed for.
 */
export const SOS_RENOTIFY_AFTER_MS = 15 * 1000;

/** Whether an alert raised at `createdAt` is old enough (15 seconds, inclusive) that a repeat press may re-run its notification if none went out. Pure: `now` is an argument. */
export function isRenotifyDue(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() >= SOS_RENOTIFY_AFTER_MS;
}

/** A location ping older than this is not "where they are" any more, so it is not used to place an SOS. */
export const SOS_PING_MAX_AGE_MS = 15 * 60 * 1000;

export interface SosCoords {
  lat: number;
  lng: number;
}

/**
 * The position in a request body, or `null` if there is not a usable one.
 *
 * Usable means **both** halves are finite numbers inside the real ranges
 * and the pair is not exactly `0,0`. Half a pair is dropped rather than
 * kept: a latitude with no longitude places nobody. `0,0` is dropped
 * because it is what a client sends when it has no fix and no better idea
 * — a real place in the Gulf of Guinea, and never where a Chandigarh rider
 * is; an admin map with a marker there hides a real gap as a real answer.
 */
export function sanitizeCoords(lat: unknown, lng: unknown): SosCoords | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

/** Whether a stored ping is fresh enough (15 minutes, inclusive) to stand in for a position the rider did not send. */
export function isPingFresh(recordedAt: Date, now: Date): boolean {
  return now.getTime() - recordedAt.getTime() <= SOS_PING_MAX_AGE_MS;
}

/**
 * Whether an SOS created at `createdAt` is still "the same alert" as one
 * being raised at `now`. Exclusive at the boundary: at exactly ten minutes
 * the earlier alert has had its window, and a press then is a fresh one.
 */
export function isWithinDuplicateWindow(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() < SOS_DUPLICATE_WINDOW_MS;
}

/**
 * The position a **new** SOS is stored with: what the rider sent, else
 * their newest fresh ping, else nothing. Never a made-up value.
 */
export function coordsForNewSos(sent: SosCoords | null, freshPing: SosCoords | null): SosCoords | null {
  return sent ?? freshPing ?? null;
}

/**
 * What to write onto an existing (duplicate) SOS, or `null` for "leave it
 * alone". A position the rider sent **now** is always better than what was
 * stored a minute ago — they may be moving, or the first press may have
 * had none — so it replaces it. A ping-derived position only fills a
 * blank; it never overwrites something the rider actually said.
 */
export function coordsToRefresh(
  stored: { lat: number | null; lng: number | null },
  sent: SosCoords | null,
  freshPing: SosCoords | null,
): SosCoords | null {
  if (sent) return sent;
  if ((stored.lat === null || stored.lng === null) && freshPing) return freshPing;
  return null;
}

export interface SosAlert {
  sosId: string;
  riderName: string;
  riderPhone: string | null;
  jobRef: string | null;
  coords: SosCoords | null;
  vehicleType: string | null;
  createdAt: Date;
}

export interface SosMessage {
  /** In-app title and email subject. */
  title: string;
  /** One-line body for the in-app inbox, SMS and WhatsApp. */
  short: string;
  /** Paragraphs for the email. */
  paragraphs: string[];
  facts: Array<{ label: string; value: string }>;
  mapUrl: string | null;
  queueUrl: string;
}

/** A place a phone can open — a plain maps link, so it works from an SMS with no app installed. */
export function mapLink(coords: SosCoords): string {
  return `https://www.google.com/maps?q=${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`;
}

/**
 * The alert an admin receives. Says what happened, who, where, and where to
 * act — and says plainly when there is **no position**, so nobody reads
 * "location: 0,0" or an empty field as a place.
 */
export function buildSosMessage(rawAlert: SosAlert, siteUrl: string): SosMessage {
  // The rider's own free text goes into SMS, WhatsApp and the inbox as plain
  // text (see `notification-text.ts`): one line, no links, capped. Every
  // channel is built from this one copy.
  const alert: SosAlert = { ...rawAlert, riderName: plainLabel(rawAlert.riderName, ALERT_NAME_MAX) || 'A rider' };
  const queueUrl = `${siteUrl}/admin/sos`;
  const mapUrl = alert.coords ? mapLink(alert.coords) : null;
  const where = mapUrl ? `Location: ${mapUrl}` : 'No location was available — call the rider.';
  const contact = alert.riderPhone ? ` Call ${alert.riderPhone}.` : '';

  const title = `SOS from rider ${alert.riderName}`;
  const short =
    `${alert.riderName} pressed SOS${alert.jobRef ? ` on job ${alert.jobRef}` : ''}.${contact} ` +
    `${where} Open the queue: ${queueUrl}`;

  const facts: SosMessage['facts'] = [
    { label: 'Rider', value: alert.riderName },
    { label: 'Phone', value: alert.riderPhone ?? 'Not on file' },
    ...(alert.vehicleType ? [{ label: 'Vehicle', value: alert.vehicleType.replace(/_/g, ' ') }] : []),
    { label: 'Job', value: alert.jobRef ?? 'Not on a delivery' },
    { label: 'Location', value: mapUrl ?? 'Not available' },
    { label: 'Raised at', value: alert.createdAt.toISOString() },
  ];

  const paragraphs = [
    `${alert.riderName} has pressed the SOS button in the rider app${alert.jobRef ? ` while on job ${alert.jobRef}` : ''}. Treat it as an emergency until you have spoken to them.`,
    alert.riderPhone
      ? `Call them on ${alert.riderPhone} first, then acknowledge the alert in the queue so the rest of the team knows it is being handled.`
      : 'There is no phone number on file for this rider — use the queue to see their details, then acknowledge the alert so the rest of the team knows it is being handled.',
    mapUrl ? `Their last position: ${mapUrl}` : 'The app could not send a position with this alert.',
  ];

  return { title, short, paragraphs, facts, mapUrl, queueUrl };
}
