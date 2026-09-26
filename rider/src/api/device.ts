/**
 * `PUT /rider/me/device` and `POST /rider/me/device/unregister`
 * (docs/RIDER-APP.md R6a — see the "R6a contract" block in `./types.ts`).
 * `src/push/register.ts` registers, `src/push/signOut.ts` unregisters; nothing
 * else in the app calls either.
 *
 * **Real errors, thrown.** Neither swallows a refusal: the caller decides what
 * to ignore. Registration reports a failure and tries again on the next
 * foreground; sign-out ignores one on purpose (it is best effort, and a stranded
 * row is pruned by FCM's own `UNREGISTERED` answer the first time a push to it
 * fails). A `POST` and not a `DELETE` for the unregister because a `DELETE`
 * body is dropped by some clients — the same reason the deletion request is a
 * `POST`.
 *
 * The token appears in the request body and nowhere else: not in the path, not
 * in a query string (a URL is logged by every proxy on the way).
 */
import { http, type RequestOptions } from "./http";
import type { RegisterDeviceRequest, RegisterDeviceResponse, UnregisterDeviceResponse } from "./types";

export function registerDevice(body: RegisterDeviceRequest): Promise<RegisterDeviceResponse> {
  return http.put<RegisterDeviceResponse>("/rider/me/device", body);
}

/** `options.signal` is for sign-out, which gives the request a few seconds and then abandons it — see `push/signOut.ts`. */
export function unregisterDevice(token: string, options?: Pick<RequestOptions, "signal">): Promise<UnregisterDeviceResponse> {
  return http.post<UnregisterDeviceResponse>("/rider/me/device/unregister", { token }, options);
}
