/**
 * Where a failure goes when there is no server log to fall back on.
 *
 * On the web a broken page still leaves a trace: nginx has the request,
 * the API has the 5xx, and every 5xx carries an 8-hex `reference` in the
 * body, the `X-Request-Id` header and the log line. A crash on a
 * stranger's phone leaves nothing, forever — which is why F9 put crash
 * and error reporting in A0, before any screen was written.
 *
 * **The seam is here now; the provider is not.** `SENTRY_DSN` is unset on
 * the server too — TODOS.md calls it the largest ops gap — and the owner
 * closes it in the config week (gate UC1). So this follows the rule the
 * server already applies to Resend, Twilio and WhatsApp: **an unset
 * credential is a logged stub, not a throw**, and the stub is a supported
 * state rather than a broken one. Wiring `@sentry/react-native` later is
 * one function body, and every failure path already routes through here.
 *
 * Adding the Sentry native module is a dev-client rebuild — it joins the
 * ledger in docs/APP.md §6 on the day it lands, not before.
 */

export interface ErrorContext {
  /** Where it happened, in our words: "session.persist", "cart.add". */
  where: string;
  /**
   * The 8-hex id the server attaches to every 5xx. Carrying it is what
   * makes a phone crash and a server log line the same incident rather
   * than two reports nobody can join.
   */
  reference?: string;
  extra?: Record<string, unknown>;
}

export type Reporter = (err: unknown, context: ErrorContext) => void;

const logToConsole: Reporter = (err, context) => {
  const ref = context.reference ? ` [ref ${context.reference}]` : "";
  console.warn(`[${context.where}]${ref}`, err);
};

let reporter: Reporter = logToConsole;

/** Called once at boot, by whatever provider is configured. */
export function setReporter(fn: Reporter): void {
  reporter = fn;
}

export function reportError(err: unknown, context: ErrorContext): void {
  try {
    reporter(err, context);
  } catch {
    // A diagnostic must never become the fault. Same rule as
    // `platform/reachability.ts`.
  }
}

/** Pulls the server's reference off an `ApiError` without importing it (no cycle). */
export function referenceOf(err: unknown): string | undefined {
  const ref = (err as { reference?: unknown } | null)?.reference;
  return typeof ref === "string" ? ref : undefined;
}
