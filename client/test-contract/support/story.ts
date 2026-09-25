/**
 * Sequential steps that share state.
 *
 * The run is one story — an operator reviewing riders, moving a deposit and a
 * payout, working the despatch queue — so a step is meaningless once an
 * earlier one has failed. Jest would run it anyway and report a wall of
 * failures whose real cause is scrolled off the top; here each later step
 * fails at once with the name of the step that broke, and only that one
 * carries the real error.
 *
 * (Copied from `rider/test/contract/support/story.ts`.)
 */

let broken: string | null = null;

export function step(name: string, fn: () => Promise<void>, options: { timeoutMs?: number; fatal?: boolean } = {}): void {
  const { timeoutMs = 60_000, fatal = true } = options;
  it(
    name,
    async () => {
      if (broken) throw new Error(`not run: an earlier step failed — "${broken}"`);
      try {
        await fn();
      } catch (error) {
        if (fatal) broken = name;
        throw error;
      }
    },
    timeoutMs,
  );
}

export function storyBroken(): string | null {
  return broken;
}

/** Poll until `probe` answers something other than `undefined`, or fail with what was last seen. */
export async function waitFor<T>(
  what: string,
  probe: () => Promise<T | undefined>,
  options: { timeoutMs?: number; intervalMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 30_000, intervalMs = 400 } = options;
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  for (;;) {
    try {
      const value = await probe();
      if (value !== undefined) return value;
    } catch (error) {
      lastError = error;
    }
    if (Date.now() > deadline) {
      throw new Error(`timed out after ${timeoutMs} ms waiting for ${what}${lastError ? ` (last error: ${String(lastError)})` : ""}`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** Runs `fn` and returns the error it threw, or fails the step if it did not throw. */
export async function refusal<T extends Error = Error>(what: string, fn: () => Promise<unknown>): Promise<T> {
  try {
    await fn();
  } catch (error) {
    return error as T;
  }
  throw new Error(`${what}: expected the server to refuse, but it answered`);
}

/**
 * Every field the client sent must come back under the same name with the value
 * it sent, apart from the normalisations the server is documented to make
 * (`normalise`: field -> what the sent value should read as). A field the
 * server stored under another name, or dropped, is exactly the mismatch a
 * screen only notices when an admin reopens the record and finds a blank.
 */
export function expectEcho(
  label: string,
  received: object,
  sent: Record<string, unknown>,
  normalise: Record<string, (value: never) => unknown> = {},
): void {
  const actual = received as Record<string, unknown>;
  const differences: string[] = [];
  for (const [key, value] of Object.entries(sent)) {
    if (value === undefined) continue;
    const expected = normalise[key] ? normalise[key](value as never) : value;
    if (JSON.stringify(actual[key]) !== JSON.stringify(expected)) {
      differences.push(`${key}: sent ${JSON.stringify(value)}, expected back ${JSON.stringify(expected)}, got ${JSON.stringify(actual[key])}`);
    }
  }
  if (differences.length > 0) throw new Error(`${label}: the server did not echo what the app sent:\n  - ${differences.join("\n  - ")}`);
}

/**
 * A behaviour that is wrong today, pinned so its fix is noticed and the harness
 * still passes in the meantime.
 *
 * `actual` must equal `today` (the wrong answer, written down); the moment it
 * equals `correct` instead, this throws and asks for the pin to be deleted and
 * the assertion made strict. Every call site names the defect in its `what`, and
 * every defect pinned this way is listed in the run's report (`openIssues`) — a
 * pin is a way of not losing a finding, never a way of ignoring one.
 */
export function pinnedDefect<T>(what: string, actual: T, today: T, correct: T): void {
  if (JSON.stringify(actual) === JSON.stringify(correct)) {
    throw new Error(`${what}: the server now does the right thing (${JSON.stringify(correct)}). Delete this pin from the story and assert it strictly.`);
  }
  if (JSON.stringify(actual) !== JSON.stringify(today)) {
    throw new Error(`${what}: expected the pinned (wrong) answer ${JSON.stringify(today)} or the correct ${JSON.stringify(correct)}, got ${JSON.stringify(actual)}`);
  }
}
