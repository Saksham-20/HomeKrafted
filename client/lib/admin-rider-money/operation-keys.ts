/**
 * Idempotency keys for the money writes on the rider screens.
 *
 * **One key per operation, not per click.** `verify`, `pay` and `generate`
 * are `Idempotency-Key`-guarded on the server (`deposits.controller.ts`,
 * `payouts.controller.ts`): a second request with the same key replays the
 * first answer instead of running again. A key minted on every click does
 * nothing for the case it exists for — a request that timed out after the
 * server had already committed it, retried by an operator who could not
 * tell. That retry has to carry the *same* key.
 *
 * So a key belongs to an **operation** (verify *this* deposit, pay *this*
 * payout, generate *this* period), is handed out the first time it is
 * asked for, and is kept — through failures, through a retry — until the
 * operation is over: `release` on success, or when the operator abandons
 * the step. The next attempt at the same thing then starts fresh, which is
 * what makes "generate this period again next week for a rider who has
 * joined since" a real second run rather than a replay of the first
 * answer.
 *
 * The server does **not** consume a key when the work throws (its
 * `IdempotencyService.run` rolls the claim back with the transaction), so
 * keeping a key across a refusal is safe: the retry runs the work again.
 *
 * Pure: the caller supplies how a key is minted (`crypto.randomUUID` in the
 * browser, a counter in a test).
 */
export interface OperationKeys {
  /** The key for this operation — minted on first use, the same one until it is released. */
  keyFor(operation: string): string;
  /** The operation is over (done, or abandoned): the next attempt gets a new key. */
  release(operation: string): void;
}

export function createOperationKeys(mint: () => string): OperationKeys {
  const held = new Map<string, string>();
  return {
    keyFor(operation) {
      const existing = held.get(operation);
      if (existing !== undefined) return existing;
      const fresh = mint();
      held.set(operation, fresh);
      return fresh;
    },
    release(operation) {
      held.delete(operation);
    },
  };
}

/** Verify one deposit. */
export function depositVerifyOperation(depositId: string): string {
  return `rider-deposit:verify:${depositId}`;
}

/** Record one payout as paid. */
export function payoutPayOperation(payoutId: string): string {
  return `rider-payout:pay:${payoutId}`;
}

/** Generate the payouts for one period. The period is part of the identity: a different period is a different operation. */
export function payoutGenerateOperation(from: string, to: string): string {
  return `rider-payout:generate:${from}:${to}`;
}
