import { ApiError } from "@/lib/api/http";

/**
 * A 403 from the API: the account is signed in but the section is not its
 * own (`unavailable`), which is a different thing from "we could not tell"
 * (`loadError`). The portal kit keeps the two apart — a screen that folds a
 * failed read into "not yours" hides a broken API, and one that folds a 403
 * into "try again" invites a retry that cannot work.
 */
export function isForbiddenError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}
