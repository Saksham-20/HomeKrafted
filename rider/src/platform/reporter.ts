/**
 * Where a failure goes when there is no server log to fall back on.
 * Copied from `mobile/src/platform/reporter.ts` — same seam, no provider
 * wired yet. `SENTRY_DSN` is unset on the server too; this follows the
 * rule the server already applies to every unset provider: a logged stub
 * is a supported state, not a throw.
 */

export interface ErrorContext {
  /** Where it happened, in our words: "session.persist", "onboarding.submit". */
  where: string;
  /** The 8-hex id the server attaches to every 5xx. */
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
    // A diagnostic must never become the fault.
  }
}

/** Pulls the server's reference off an `ApiError` without importing it (no cycle). */
export function referenceOf(err: unknown): string | undefined {
  const ref = (err as { reference?: unknown } | null)?.reference;
  return typeof ref === "string" ? ref : undefined;
}
