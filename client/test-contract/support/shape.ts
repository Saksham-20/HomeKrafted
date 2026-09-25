/**
 * A runtime shape check, small on purpose.
 *
 * **Why this exists.** The rider app's types (`src/api/types.ts`) are hand
 * written from a contract, and TypeScript erases them before a request is
 * ever made. Every unit test in this app hands the app a fixture the app's
 * own author typed, so a field the server names differently, nests
 * differently, sends as `null` where the type says "absent", or omits
 * altogether, passes every one of them. The class of bug is a payload the
 * type calls `note?: string` arriving as `note: null`, a `deletionRequestedAt`
 * the screen branches on arriving under another key, or an empty 200 body
 * where the type promised an object.
 *
 * This checks a *real* response against a description of what the app's
 * types say it will get, and reports every disagreement with its path, not
 * just the first.
 *
 * **The rules that matter**
 * - A required field that is absent is an error (`expected string, got
 *   undefined (missing)`). JSON has no `undefined`, so "absent" is exactly a
 *   missing key.
 * - `optional(x)` means the key may be **missing**, and nothing else: a
 *   `null` is a disagreement with a type written `field?: T`. That is the
 *   null-versus-undefined bug, and it is the reason this is not just
 *   `typeof value === ...`.
 * - `nullable(x)` means the key is present and may be `null`.
 *   `optional(nullable(x))` is the type `field?: T | null`.
 * - Extra keys are ignored: the app's own types say "a wider server payload
 *   must never break this app", and that is a property worth keeping. Use
 *   `assertNoKeys` for the fields that must *never* appear (an OTP, a
 *   storage key).
 */

export type Problems = string[];

/**
 * A check carries, in its type only, the TypeScript type of the value it
 * accepts. That is what lets `shapes.ts` annotate each check with the app's
 * own type (`const riderMe: Check<RiderMe> = t.object({...})`): if the app's
 * type and the check disagree — a field the type calls `email?: string` that
 * the check knows is `string | null` — `tsc` fails, so the by-hand mirror can
 * no longer drift from `src/api/types.ts` without somebody being told. The
 * `__shape` member exists only in the type; no runtime value has it.
 */
export type Check<T = unknown> = ((value: unknown, path: string, problems: Problems) => void) & {
  readonly __shape: () => T;
};

/** The TypeScript type a check accepts. */
export type Infer<C> = C extends { readonly __shape: () => infer T } ? T : never;

function kind(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "undefined (missing)";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

/** Builds a check from its runtime function, stating the type it accepts. */
function check<T>(run: (value: unknown, path: string, problems: Problems) => void): Check<T> {
  return run as Check<T>;
}

function primitive<T extends string | number | boolean>(name: "string" | "number" | "boolean"): Check<T> {
  return check<T>((value, path, problems) => {
    if (typeof value !== name || (name === "number" && !Number.isFinite(value))) {
      problems.push(`${path}: expected ${name}, got ${kind(value)}`);
    }
  });
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

export const t = {
  string: primitive<string>("string"),
  number: primitive<number>("number"),
  boolean: primitive<boolean>("boolean"),
  /** A string with something in it — for ids and URLs, where `""` is as wrong as a missing key. */
  nonEmptyString: check<string>((value, path, problems) => {
    if (typeof value !== "string" || value.trim() === "") {
      problems.push(`${path}: expected a non-empty string, got ${typeof value === "string" ? "an empty string" : kind(value)}`);
    }
  }),
  /** `YYYY-MM-DD`. */
  isoDate: check<string>((value, path, problems) => {
    if (typeof value !== "string" || !ISO_DATE.test(value) || Number.isNaN(Date.parse(value))) {
      problems.push(`${path}: expected an ISO date (YYYY-MM-DD), got ${JSON.stringify(value)}`);
    }
  }),
  /** A full ISO-8601 instant, as `Date#toISOString` writes it. */
  isoDateTime: check<string>((value, path, problems) => {
    if (typeof value !== "string" || !ISO_DATE_TIME.test(value) || Number.isNaN(Date.parse(value))) {
      problems.push(`${path}: expected an ISO date-time, got ${JSON.stringify(value)}`);
    }
  }),
  /** A whole number — a count, a page, a radius in whole kilometres. */
  integer: check<number>((value, path, problems) => {
    if (typeof value !== "number" || !Number.isInteger(value)) problems.push(`${path}: expected an integer, got ${kind(value)}${typeof value === "number" ? ` (${value})` : ""}`);
  }),
  /** A string that matches `pattern`; `label` says what it should look like. */
  matching: (pattern: RegExp, label: string): Check<string> =>
    check<string>((value, path, problems) => {
      if (typeof value !== "string" || !pattern.test(value)) problems.push(`${path}: expected ${label}, got ${JSON.stringify(value)}`);
    }),
  literal: <const L extends string | number | boolean>(expected: L): Check<L> =>
    check<L>((value, path, problems) => {
      if (value !== expected) problems.push(`${path}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`);
    }),
  oneOf: <const V extends readonly string[]>(...allowed: V): Check<V[number]> =>
    check<V[number]>((value, path, problems) => {
      if (typeof value !== "string" || !allowed.includes(value)) {
        problems.push(`${path}: expected one of ${allowed.join(" | ")}, got ${JSON.stringify(value)}`);
      }
    }),
  /** Present, and `null` is fine. */
  nullable: <T>(inner: Check<T>): Check<T | null> =>
    check<T | null>((value, path, problems) => {
      if (value === null) return;
      inner(value, path, problems);
    }),
  /** May be missing. `null` is NOT fine — that is a different claim (`nullable`). */
  optional: <T>(inner: Check<T>): Check<T | undefined> =>
    check<T | undefined>((value, path, problems) => {
      if (value === undefined) return;
      inner(value, path, problems);
    }),
  arrayOf: <T>(inner: Check<T>): Check<T[]> =>
    check<T[]>((value, path, problems) => {
      if (!Array.isArray(value)) {
        problems.push(`${path}: expected array, got ${kind(value)}`);
        return;
      }
      value.forEach((item, index) => inner(item, `${path}[${index}]`, problems));
    }),
  object: <F extends Record<string, Check<unknown>>>(fields: F): Check<{ [K in keyof F]: Infer<F[K]> }> =>
    check<{ [K in keyof F]: Infer<F[K]> }>((value, path, problems) => {
      if (value === null || typeof value !== "object" || Array.isArray(value)) {
        problems.push(`${path}: expected object, got ${kind(value)}`);
        return;
      }
      const record = value as Record<string, unknown>;
      for (const [key, inner] of Object.entries(fields)) {
        inner(record[key], `${path}.${key}`, problems);
      }
    }),
  any: check<unknown>(() => undefined),
} as const;

/** `optional(nullable(x))` — the type `field?: T | null`. */
export const optionalNullable = <T>(inner: Check<T>): Check<T | null | undefined> => t.optional(t.nullable(inner));

/** Runs a check and returns every disagreement; empty means the value has the shape. */
export function problemsWith(value: unknown, against: Check<unknown>, root = "$"): Problems {
  const problems: Problems = [];
  against(value, root, problems);
  return problems;
}

/** Throws one error naming every disagreement. `label` says which call this was. */
export function expectShape(value: unknown, against: Check<unknown>, label: string): void {
  const problems = problemsWith(value, against);
  if (problems.length > 0) {
    throw new Error(
      `${label}: the server's response does not have the shape the app's types promise.\n` +
        problems.map((p) => `  - ${p}`).join("\n") +
        `\n  response: ${truncate(JSON.stringify(value))}`,
    );
  }
}

function truncate(text: string | undefined, max = 600): string {
  const s = text ?? "undefined";
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/**
 * Every key path at which one of `forbidden` appears anywhere in `value`,
 * however deeply nested. For the fields a payload must never carry — an
 * OTP, a storage key, an address — where "the type does not name it" proves
 * nothing about what the server sends.
 */
export function keysFound(value: unknown, forbidden: readonly string[], path = "$"): string[] {
  if (value === null || typeof value !== "object") return [];
  if (Array.isArray(value)) return value.flatMap((item, i) => keysFound(item, forbidden, `${path}[${i}]`));
  const found: string[] = [];
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (forbidden.includes(key)) found.push(`${path}.${key}`);
    found.push(...keysFound(child, forbidden, `${path}.${key}`));
  }
  return found;
}

export function assertNoKeys(value: unknown, forbidden: readonly string[], label: string): void {
  const found = keysFound(value, forbidden);
  if (found.length > 0) {
    throw new Error(`${label}: the response carries a field it must never carry: ${found.join(", ")}`);
  }
}
