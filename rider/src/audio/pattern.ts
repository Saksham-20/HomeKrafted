/**
 * The offer's vibration, in one place because two things must agree on it: the
 * in-app modal (`ring.ts`, `Vibration.vibrate(pattern, true)`) and the Android
 * notification channel a push rings on (`push/channel.ts`). A rider feels the
 * same beat whether the app was open or the system drew the notification.
 *
 * Mirrors the WAV's own beep–beep–pause shape (two 240ms tones 140ms apart,
 * then a pause — `scripts/generate-ring-tone.mjs`) so the motor pulses in time
 * with what is audible. Index 0 is the initial delay (none); after that it
 * alternates vibrate, pause.
 *
 * No React Native or Expo import: `push/channel.ts` reads it without pulling in
 * `expo-audio`.
 */
export const OFFER_VIBRATION_PATTERN: readonly number[] = [0, 240, 140, 240, 520];
