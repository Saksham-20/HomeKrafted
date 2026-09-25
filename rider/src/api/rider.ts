/**
 * The `/rider-enrolment` and `/rider/me/*` routes (docs/RIDER-APP.md §4,
 * R1). `server/src/rider/**` does not exist yet — this is written against
 * the documented contract, not a live server; reconcile once R1 lands
 * (see the build report).
 */
import { http, ApiError } from "./http";
import type { AuthResult } from "./auth";
import type {
  RiderApplicationFields,
  RiderMe,
  RiderZone,
  SubmitConsentsRequest,
  SubmitRefusal,
} from "./types";

/**
 * `POST /rider-enrolment` — creates the `Rider` row for the signed-in
 * caller, flips `User.role` `consumer` → `rider`, and returns a **fresh**
 * token pair (role is a JWT claim, so the old one is stale the instant
 * this succeeds). Idempotent for an existing rider.
 *
 * A `seller` or `admin` account gets a 409 — surfaced here as a plain
 * `ApiError` the caller (the login screen) shows verbatim, per the
 * server's own copy: "This number already has a HomeKrafter/admin
 * account — use a different number to ride."
 *
 * Deliberately does NOT persist the result, for the same reason
 * `api/auth.ts#verifyOtp` doesn't — `AuthContext.signIn` is the one path
 * a session can be written through. The caller passes what this returns
 * to `useAuth().signIn(result)`.
 */
export function enrolRider(): Promise<AuthResult> {
  return http.post<AuthResult>("/rider-enrolment");
}

export function getMe(): Promise<RiderMe> {
  return http.get<RiderMe>("/rider/me");
}

/** `PUT /rider/me/application` — partial; a screen saves only the fields on it so a rider can quit and resume. */
export function updateApplication(fields: RiderApplicationFields): Promise<RiderMe> {
  return http.put<RiderMe>("/rider/me/application", fields);
}

export function submitConsents(body: SubmitConsentsRequest): Promise<RiderMe> {
  return http.post<RiderMe>("/rider/me/consents", body);
}

/**
 * `POST /rider/me/submit` — `applied → under_review`. Refuses (400) with
 * `{ message, missing: string[] }` when the application or its documents
 * are incomplete; that body rides on `ApiError.body` normally, and is
 * copied onto `ApiError.missing` here so the review screen can read it
 * without a second parse.
 */
export async function submitApplication(): Promise<RiderMe> {
  try {
    return await http.post<RiderMe>("/rider/me/submit");
  } catch (err) {
    if (err instanceof ApiError && err.status === 400 && err.body) {
      const body = err.body as { error?: SubmitRefusal } | SubmitRefusal;
      const refusal = "missing" in body ? body : body.error;
      if (refusal?.missing) err.missing = refusal.missing;
    }
    throw err;
  }
}

/** Requires auth — `/rider/*` is `@Roles('rider')` at the class (docs/RIDER-APP.md §4). */
export function getZones(): Promise<RiderZone[]> {
  return http.get<RiderZone[]>("/rider/zones");
}
