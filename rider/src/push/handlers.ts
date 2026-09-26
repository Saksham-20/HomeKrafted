/**
 * What a push means to the app — the whole routing table, pure (R6a; docs/RIDER-APP.md
 * D7). No React, no Expo, no clock, no query client: a notification's `data` goes in,
 * what to refetch / how to show it in the foreground / where a tap goes comes out.
 * `apply.ts` does the doing; `foreground.ts` and `usePushNotifications.ts` do the wiring.
 *
 * **A push is a fast path, never the source of truth.** Polling is not removed (D7):
 * a push says "look again now", and what the app then shows is whatever the server
 * answers. So nothing here trusts a value in `data` for anything but *which question to
 * ask*, and an offer's countdown still comes from `GET /rider/offers/current`.
 *
 * **`data` is untrusted input.** It normally comes from our server through FCM, but it
 * reaches the app as `notification.request.content.data`, and on Android a notification
 * response for a tapped notification is rebuilt from the launching intent's extras
 * (`expo-notifications`' `toResponseBundleFromExtras`) — an intent is something other
 * software can build. So: every value must be a string, an unknown or missing `type` is nothing at all
 * (never a throw), and an id is checked against a strict charset before it is allowed
 * near a route (`/job/${jobId}` with a `jobId` of `../account/data` or `x?y=1` must not
 * become somebody's navigation). The type is matched with a `switch`, never used as a
 * key into an object — `"constructor"` and `"__proto__"` are valid property names and a
 * table lookup on them answers something.
 *
 * The three types are the server's (`server/src/rider/rider-push.ts`), and the message is
 * hybrid (a notification *and* data): when the app is closed the system draws it on the
 * `offers` channel without us, and this file is what runs when the app is open or the
 * rider taps it. Every value in `data` is a string.
 */

export type PushType = "offer" | "job_assigned" | "job_cancelled";

export type PushAction =
  | { type: "offer"; offerId: string }
  | { type: "job_assigned"; jobId: string }
  | { type: "job_cancelled"; jobId: string };

/** What a push makes the app ask the server again. */
export interface PushEffects {
  /** `GET /rider/offers/current` — the offer modal's own query. */
  refetchOffer: boolean;
  /** `GET /rider/jobs/active` — Home's active-job card and the job screen's. */
  refetchActiveJob: boolean;
}

/**
 * `NotificationBehavior` for a notification that arrives while the app is open.
 * `shouldSetBadge` is iOS-only and always false here.
 */
export interface ForegroundBehavior {
  shouldShowBanner: boolean;
  shouldShowList: boolean;
  shouldPlaySound: boolean;
  shouldSetBadge: boolean;
}

export type TapTarget = "home" | "job";

export interface PushRoute {
  effects: PushEffects;
  foreground: ForegroundBehavior;
  tap: TapTarget;
}

/**
 * **Foreground, `offer`: nothing shown, nothing played.** The offer modal already rings
 * (`audio/ring.ts`, through `expo-audio`, looping until answered) — a banner and a system
 * sound on top of it is two rings, which is the bug. It also is not listed in the shade:
 * an offer is answered or expired within 45 seconds, and a stale "New delivery offer" left
 * in the tray after it is worse than none. (Android: with neither banner nor list the
 * system presents nothing, and `shouldPlaySound: false` plays nothing.)
 *
 * **Foreground, the two job types: a banner, and therefore a sound.** On Android
 * `shouldPlaySound: false` marks the notification silent and a silent notification never
 * pops up ("the drop-down notification alert not showing, no matter what the priority
 * is" — the `NotificationBehavior` docs), so a banner and the channel's sound go
 * together. The sound is the `offers` channel's ring, played once, because that is the
 * channel the server sends these on: the same thing the rider would have heard had the app
 * been closed. An admin handing a rider work, or taking it away, is worth being heard.
 *
 * **Taps.** `offer` and `job_cancelled` open Home (an offer is answered from Home's
 * modal; a cancelled job has no screen left to open). `job_assigned` opens that job.
 */
export const PUSH_ROUTES: Readonly<Record<PushType, PushRoute>> = {
  offer: {
    effects: { refetchOffer: true, refetchActiveJob: false },
    foreground: { shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false },
    tap: "home",
  },
  job_assigned: {
    effects: { refetchOffer: false, refetchActiveJob: true },
    foreground: { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false },
    tap: "job",
  },
  job_cancelled: {
    effects: { refetchOffer: false, refetchActiveJob: true },
    foreground: { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false },
    tap: "home",
  },
};

/** No refetch at all — what an unknown or malformed push asks for. */
export const NO_EFFECTS: PushEffects = { refetchOffer: false, refetchActiveJob: false };

/**
 * An unknown or malformed notification, arriving while the app is open, shows nothing: the
 * rider is looking at the surface it would have pointed to, and a tap target that goes
 * nowhere is worse than none. (When the app is closed the system draws it regardless.)
 */
export const HIDDEN: ForegroundBehavior = {
  shouldShowBanner: false,
  shouldShowList: false,
  shouldPlaySound: false,
  shouldSetBadge: false,
};

export const HOME_HREF = "/(app)/(tabs)";

/** Ids are cuids today; this accepts any short token of the same alphabet and nothing that could be a path, a query or a fragment. */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function isId(value: unknown): value is string {
  return typeof value === "string" && ID.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The action a notification's `data` asks for, or `null` — for a missing or non-object
 * `data`, an unknown or non-string `type`, or a required id that is missing, not a string
 * or not a plain id. Never throws.
 */
export function parsePushData(data: unknown): PushAction | null {
  if (!isRecord(data)) return null;
  const type = data.type;
  switch (type) {
    case "offer":
      return isId(data.offerId) ? { type, offerId: data.offerId } : null;
    case "job_assigned":
    case "job_cancelled":
      return isId(data.jobId) ? { type, jobId: data.jobId } : null;
    default:
      return null;
  }
}

export function effectsFor(action: PushAction | null): PushEffects {
  return action ? PUSH_ROUTES[action.type].effects : NO_EFFECTS;
}

export function foregroundBehaviorFor(action: PushAction | null): ForegroundBehavior {
  return action ? PUSH_ROUTES[action.type].foreground : HIDDEN;
}

/** The route a tap opens, or `null` for a push the app does not understand (a tap on one goes nowhere). */
export function tapHrefFor(action: PushAction | null): string | null {
  if (!action) return null;
  // Only a job push carries a `jobId` (`parsePushData` refuses one without), so the `job` target and the narrowing agree.
  if (PUSH_ROUTES[action.type].tap === "job" && action.type !== "offer") return `/job/${action.jobId}`;
  return HOME_HREF;
}
