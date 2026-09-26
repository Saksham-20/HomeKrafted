import type { FcmMessage } from './fcm.client';

/**
 * What each rider push says (R6a) — three pure builders, no Prisma, no clock, no
 * network. Everything a push may say is decided here so it can be read and
 * tested in one place; `RiderPushService` only loads ids and sends.
 *
 * **A lock screen is a public surface.** These strings are drawn by the system
 * on a locked phone in a pocket, in a café, on a bike's handlebar mount. So a
 * title, a body or a `data` value carries **only** the job number (`HKD-…`), an
 * offer id, a job id and a time — never a pickup or drop address, a buyer's or a
 * kitchen's name, a phone number, an amount or the delivery code. The builders
 * are handed exactly those few fields and nothing wider, and
 * `rider-push.spec.ts` scans this file's *code* (strings blanked, so the prose
 * "pickup details" below is fine and a `job.pickupPhone` is not) for every
 * identifier that would let one in.
 *
 * **English only.** Hindi and Punjabi push text is a known gap, on purpose: the
 * server does not translate, and a wrong Punjabi sentence on a lock screen is
 * worse than an English one. The app's own screens are localised; this is the
 * system notification only.
 *
 * **The message is hybrid — a notification *and* data — and rides the `offers`
 * channel.** A data-only message cannot ring an app Android has killed without a
 * headless background task; a hybrid one is drawn by the system on the channel
 * the app created, with that channel's own sound, and the same `data` reaches the
 * app's handler when it is in the foreground. The three carry different `tag`s
 * (an offer's id, a job's id) so a later push about the same thing replaces an
 * earlier one instead of stacking.
 *
 * **`ttl` is a promise not to be late.** An offer's ttl is the seconds left on
 * it, so a ring can never arrive after the offer has expired and the rider have
 * nothing to accept. The two job pushes are worth ten minutes: long enough for a
 * rider through a tunnel, short enough that a phone switched off overnight does
 * not announce yesterday's delivery in the morning (FCM's own default is four
 * weeks). The app re-reads its active job on foreground either way.
 */

export type PushPayload = Omit<FcmMessage, 'token'>;

/** The Android notification channel the rider app creates (`rider/src/push/channel.ts`). Renaming it silently downgrades every push to Android's default channel. */
export const OFFERS_CHANNEL_ID = 'offers';

/** How long an assignment or a cancellation notice is still worth delivering. */
export const JOB_PUSH_TTL_SECONDS = 600;

/** Whole seconds left on an offer, never below one — `ttl: "0s"` is FCM's "deliver now or drop", and a `0` in the body reads as already lost. */
export function offerTtlSeconds(expiresAt: Date, now: Date): number {
  return Math.max(1, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));
}

export interface OfferPushInput {
  offerId: string;
  expiresAt: Date;
  now: Date;
}

export interface JobPushInput {
  jobId: string;
  jobNumber: string;
}

function android(ttlSeconds: number, tag: string): PushPayload['android'] {
  return { priority: 'HIGH', ttl: `${ttlSeconds}s`, notification: { channel_id: OFFERS_CHANNEL_ID, tag } };
}

/** `data.expiresAt` is ISO-8601 UTC, like every other instant this API returns. */
export function buildOfferPush({ offerId, expiresAt, now }: OfferPushInput): PushPayload {
  const seconds = offerTtlSeconds(expiresAt, now);
  return {
    notification: {
      title: 'New delivery offer',
      body: `Open Homekrafted Rider to accept — you have ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`,
    },
    data: { type: 'offer', offerId, expiresAt: expiresAt.toISOString() },
    android: android(seconds, offerId),
  };
}

export function buildAssignedPush({ jobId, jobNumber }: JobPushInput): PushPayload {
  return {
    notification: {
      title: 'A delivery was assigned to you',
      body: `${jobNumber} — open the app for the pickup details.`,
    },
    data: { type: 'job_assigned', jobId },
    android: android(JOB_PUSH_TTL_SECONDS, jobId),
  };
}

export function buildCancelledPush({ jobId, jobNumber }: JobPushInput): PushPayload {
  return {
    notification: {
      title: 'Delivery cancelled',
      body: `${jobNumber} was cancelled. Open the app.`,
    },
    data: { type: 'job_cancelled', jobId },
    android: android(JOB_PUSH_TTL_SECONDS, jobId),
  };
}
