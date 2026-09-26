/**
 * Handing this phone's token back to the server on the way out (R6a).
 *
 * **Before the session goes.** `AuthContext.signOut` calls this first, then
 * `logoutSession`: the request needs the rider's bearer token, and the moment the
 * session is cleared it is an anonymous call the server would refuse. (The order is
 * pinned in `test/pushSignOut.spec.tsx`, which reads the token *inside* the mocked call.)
 *
 * **Best effort, and bounded.** A sign-out button that does nothing on a bad connection is
 * worse than a token left behind, so any failure is ignored, and the whole request is given
 * `SIGN_OUT_UNREGISTER_MS` and then aborted — a stalled connection must not hold the rider
 * on a screen that says they are signing out. A row that is stranded (the request failed,
 * or the phone was already offline) is pruned by FCM's own `UNREGISTERED` answer the first
 * time a push to it fails, and the next rider to sign in on this phone moves the token to
 * themselves.
 *
 * **The local record goes first and always**, whatever the request does, so the next
 * sign-in on this phone registers straight away instead of finding a record that says the
 * server already has it (`record.ts`).
 *
 * Never throws.
 */
import { unregisterDevice } from "@/api/device";
import { getAccessToken } from "@/platform/session";

import { clearRegistration, readRegistration } from "./record";

/** How long sign-out waits for the server before it stops waiting. */
export const SIGN_OUT_UNREGISTER_MS = 3000;

export async function unregisterThisDevice(): Promise<void> {
  const record = await readRegistration();
  await clearRegistration();
  // Never registered on this phone, or already signed out: nothing to hand back, and a
  // request with no bearer would only trigger a refresh attempt that has nothing to refresh.
  if (!record || !getAccessToken()) return;

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve();
    }, SIGN_OUT_UNREGISTER_MS);
  });
  try {
    await Promise.race([unregisterDevice(record.token, { signal: controller.signal }).then(() => undefined), gaveUp]);
  } catch {
    // Best effort — see the header.
  } finally {
    clearTimeout(timer);
  }
}
