/**
 * What `POST /auth/continue` refused, and what to do about it.
 *
 * The three outcomes are told apart by **status, never by message text**,
 * which is the API's own documented contract:
 *
 * * **400** carrying `NAME_REQUIRED:` — a new identifier with no name
 *   sent yet. Not a failure: reveal the name field and resubmit. The
 *   prefix is matched rather than the code because the error envelope
 *   derives `code` from the HTTP status alone, so every 400 arrives as
 *   `BAD_REQUEST`.
 * * **409** — the account exists and **has no password at all**. This is
 *   an approved HomeKrafter on their first ever visit, and it is the
 *   single most load-bearing branch in the sign-in flow. If it is ever
 *   "made consistent" as a 401, every real kitchen gets "Incorrect email
 *   or password" for a password that never existed, and supply-side
 *   onboarding is broken again. Send them to the code door.
 * * **401** — wrong password.
 *
 * Anything else is surfaced verbatim: the server writes sentences meant
 * to be read, and paraphrasing them in a client is how a refusal stops
 * saying what to change.
 */
import { ApiError } from "@/platform/http";

export type ContinueOutcome =
  | { kind: "name-required"; message: string }
  | { kind: "no-password"; message: string }
  | { kind: "wrong-password"; message: string }
  | { kind: "other"; message: string };

const NAME_REQUIRED_PREFIX = "NAME_REQUIRED:";

export function classifyContinueError(err: unknown): ContinueOutcome {
  if (!(err instanceof ApiError)) {
    return { kind: "other", message: err instanceof Error ? err.message : "Something went wrong." };
  }

  if (err.status === 400 && err.message.startsWith(NAME_REQUIRED_PREFIX)) {
    return {
      kind: "name-required",
      message: "Almost there — what should we call you?",
    };
  }

  if (err.status === 409) {
    return {
      kind: "no-password",
      message:
        "This account hasn't set a password yet. We'll send you a one-time code instead.",
    };
  }

  if (err.status === 401) {
    return { kind: "wrong-password", message: "That password doesn't match. Try again, or use a code." };
  }

  return { kind: "other", message: err.message };
}
