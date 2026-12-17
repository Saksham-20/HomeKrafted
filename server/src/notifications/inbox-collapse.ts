import type { Notification } from '@prisma/client';

/** One event's per-channel rows are written within one `deliver()` call — seconds apart, never minutes. */
const SAME_EVENT_MS = 60_000;

function sameEvent(a: Notification, b: Notification): boolean {
  return (
    a.category === b.category &&
    a.title === b.title &&
    a.body === b.body &&
    a.refType === b.refType &&
    a.refId === b.refId &&
    Math.abs(a.createdAt.getTime() - b.createdAt.getTime()) <= SAME_EVENT_MS
  );
}

/**
 * One inbox entry per event, not per channel.
 *
 * `NotificationsDeliveryService` records a row for every channel it sent
 * on, so a new order emailed, WhatsApped and dropped in-app showed up as
 * three unread entries. The rows stay (they are the delivery record);
 * the inbox shows one of them — the in-app copy when there is one, since
 * that is the row the person reads and marks.
 *
 * `rows` must be newest first. The group's representative is unread if
 * any copy is, so a group never hides something not yet seen.
 */
export function collapseDeliveries(rows: Notification[]): Notification[] {
  const groups: Notification[][] = [];
  for (const row of rows) {
    const group = groups.find((g) => sameEvent(g[0], row));
    if (group) group.push(row);
    else groups.push([row]);
  }
  return groups.map((group) => {
    const shown = group.find((r) => r.channel === 'inapp') ?? group[0];
    return { ...shown, read: group.every((r) => r.read) };
  });
}

/** The ids of every copy of `row`'s event, so marking one read marks the event read. */
export function siblingIds(row: Notification, candidates: Notification[]): string[] {
  return candidates.filter((c) => c.id === row.id || sameEvent(row, c)).map((c) => c.id);
}
