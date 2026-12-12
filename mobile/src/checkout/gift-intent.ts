/**
 * The app's store for the gift hand-off — memory, and deliberately only
 * memory.
 *
 * The shape, the parse and "did the buyer ask for anything" are shared
 * (`@shared/gift/gift-intent-shape`). The web's store half reads
 * `window.sessionStorage` and is **refused** by Metro: on Hermes `window`
 * exists and `sessionStorage` does not, so its own catch would swallow
 * every gift a buyer asked for, in silence. This is what replaces it.
 *
 * **A module-level variable, not AsyncStorage.** The web's is per-tab and
 * expendable; per-launch is the same promise here. Two reasons not to put
 * it on disk: a gift message is somebody's words to somebody else and
 * AsyncStorage on Android is a plaintext file (the `PERSISTED_ROOTS`
 * rule), and a hand-off that survives a relaunch would pre-tick the gift
 * box on a Thursday order for oneself — which is exactly what
 * `clearGiftIntent` exists to prevent.
 *
 * **Nothing throws.** The web store's whole `try`/`catch` shape exists so
 * a blocked storage backend leaves the page working; there is no backend
 * to block here, and that is the honest simplification rather than a
 * dropped safeguard.
 */
import {
  EMPTY_GIFT_INTENT,
  isWorthStoring,
  parseGiftIntent,
  type GiftIntent,
} from "@shared/gift/gift-intent-shape";

let stored: GiftIntent | null = null;

export function readGiftIntent(): GiftIntent {
  // A copy, not the stored object. Checkout seeds four `useState` calls
  // from this and React state is mutated by nobody, but handing out the
  // live object means one careless edit changes what the *next* screen
  // picks up — and `EMPTY_GIFT_INTENT` is a module constant, so handing
  // that one out is worse still.
  return { ...(stored ?? EMPTY_GIFT_INTENT) };
}

export function writeGiftIntent(intent: GiftIntent): void {
  // Parsed on the way in, not only on the way out. The web has to parse
  // because a string comes back from storage; doing it here too means one
  // rule decides what a valid intent is, in both packages.
  const next = parseGiftIntent(intent);
  stored = isWorthStoring(next) ? next : null;
}

export function clearGiftIntent(): void {
  stored = null;
}
