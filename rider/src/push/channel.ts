/**
 * The Android notification channel every rider push rings on (R6a; docs/RIDER-APP.md D7).
 *
 * **A channel is frozen once it exists.** Android lets an app change only a channel's
 * *name and description* after creating it — importance, sound, vibration and lock-screen
 * visibility are the rider's to change in system settings, never ours, and calling
 * `setNotificationChannelAsync` again with a different sound does nothing on a phone that
 * already has the channel. So the id is **versioned by convention**: to change the sound
 * (or the importance) later, create **`offers_v2`** and leave `offers` alone — riders keep
 * whatever they set on the old one, and the old channel is deleted in a later release, not
 * this one. Three things must move together when that happens: `OFFER_CHANNEL_ID` here, the
 * `channel_id` the server puts on every push (`OFFERS_CHANNEL_ID` in
 * `server/src/rider/rider-push.ts`), and `test/pushChannel.spec.ts`, which pins this id and
 * says what to do. A server pushing to an id the phone does not have falls back to Android's
 * default channel — a quiet notification for a 45-second offer.
 *
 * **The sound name is not the asset's name.** The bundled ring is `offer-ring.wav`, which the
 * in-app modal plays and which keeps that name. A channel plays an Android *raw resource*, and
 * a raw resource name is `[a-z][a-z0-9_]*` — no hyphen. The `expo-notifications` config plugin
 * (`sounds` in `app.json`) enforces exactly that: it copies the file to `res/raw/<same name>`
 * and refuses any other, so `offer-ring.wav` makes `expo prebuild` throw `Resource name
 * "offer-ring" is not valid`. Hence `assets/audio/offer_ring.wav`, the same bytes, written by
 * `scripts/generate-ring-tone.mjs` beside the original; the channel names that one. At
 * runtime the native side strips the extension and looks the name up in `raw`; a name it
 * cannot find is an error in the log **and a silent fall-back to the phone's default sound**
 * (and the channel is created that way — and then frozen). `test/pushConfig.spec.ts` runs the
 * plugin's own code over the file, which is what stops the two names drifting.
 *
 * **Created before the token, and before the permission prompt.** A push a phone receives for
 * a channel it does not have is drawn on the fallback channel; and on Android 13+ the system
 * notification prompt "will not appear until at least one notification channel is created"
 * (Expo's `expo-notifications` docs, read 2026-09-26) — creating one also makes the system ask
 * by itself. So this is called (a) by `registerDeviceIfPossible`, only once the permission is
 * already granted, and (b) by `requestNotificationPermission`, the one function that asks
 * (`permissions/health.ts`; reached from the Permissions screen and, once, from
 * `askForNotificationsOnce` after the first Go online). It is deliberately **not** called at app
 * start: that would move the prompt to wherever the rider happens to be.
 *
 * Idempotent — every call after the first only refreshes name and description — and Android
 * only; anywhere else it does nothing.
 */
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";

import { OFFER_VIBRATION_PATTERN } from "@/audio/pattern";

export const OFFER_CHANNEL_ID = "offers";

/** A file name, extension included, of a raw resource the config plugin copied (`app.json` → `sounds`). The native side matches on the name without it. */
export const OFFER_CHANNEL_SOUND = "offer_ring.wav";

// Shown in Android's system settings under this app, so the rider can tell what the switch is
// for. English: it is created once, before a language is necessarily chosen, and the Hindi and
// Punjabi push text is a known gap on the server side too.
export const OFFER_CHANNEL_NAME = "New delivery offers";
export const OFFER_CHANNEL_DESCRIPTION = "A ring when Homekrafted has a delivery for you, and notices about deliveries assigned to you or cancelled.";

export async function ensureOfferChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(OFFER_CHANNEL_ID, {
    name: OFFER_CHANNEL_NAME,
    description: OFFER_CHANNEL_DESCRIPTION,
    // MAX: the heads-up alert that rings. Full-screen intents are not available to a delivery
    // app on Android 14+ (D7), so this is the loudest thing a notification is allowed to be.
    importance: Notifications.AndroidImportance.MAX,
    sound: OFFER_CHANNEL_SOUND,
    vibrationPattern: [...OFFER_VIBRATION_PATTERN],
    enableVibrate: true,
    // PRIVATE: shown on a locked screen, content redacted if the rider has asked for that. The
    // server puts nothing sensitive in a push anyway — this is the second lock on the door.
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    // Not ours to override: a rider who set Do Not Disturb meant it.
    bypassDnd: false,
  });
}
