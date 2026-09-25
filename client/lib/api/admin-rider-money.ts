import type {
  AdminRiderDeposit,
  AdminRiderDepositPage,
  AdminRiderPayout,
  AdminRiderPayoutPage,
  GenerateRiderPayoutsInput,
  GenerateRiderPayoutsResult,
  RiderDepositFilter,
  RiderPayoutFilter,
  RiderPayoutPeriod,
} from "@/lib/types/rider-money";
import { ApiError, http, isMockMode } from "./http";

/**
 * The two rider finance queues (`finance` scope): `/admin/rider-deposits`
 * and `/admin/rider-payouts` — R3's server half, this is the screen half.
 *
 * **Mock mode has no rider records, and none are invented.** There is no
 * fixture for a rider's name, phone, bank details or UTR, and a made-up one
 * on a screen whose buttons record money would be worse than an empty
 * screen. So a read answers an empty result (the screen checks
 * `riderMoneyNeedsLiveApi()` and says why) and a write throws
 * `ApiError(501, "MOCK_UNSUPPORTED")` — a refusal with a sentence, never a
 * silent no-op (M36: a write that reports nothing has discarded the only
 * explanation anybody was going to get).
 *
 * **Idempotency.** `verify`, `pay` and `generate` declare an
 * `Idempotency-Key` on the server, so those three take one and send it. The
 * caller mints it **once per operation**, not per click — see
 * `lib/admin-rider-money/operation-keys.ts`. The two `reject` routes are
 * unkeyed on the server (a guarded `updateMany` makes a repeat a 409), so
 * they take none.
 *
 * **Amounts are rupees as JS numbers** (the server's mappers do
 * `Number(decimal)`); see `lib/types/rider-money.ts`.
 *
 * **Counts come from the list's own `summary`** (round-2 contract S-3), so
 * there is no per-status fan-out any more: one request answers the page and
 * what to print on every chip. `status=all` is a real filter value now.
 */

const DEPOSITS = "/admin/rider-deposits";
const PAYOUTS = "/admin/rider-payouts";

/** Payouts asked for when checking a new period for overlap — the endpoint's own `@Max(100)`. */
const OVERLAP_CHECK_PAGE_SIZE = 100;

/** True when these screens have nothing to talk to. */
export function riderMoneyNeedsLiveApi(): boolean {
  return isMockMode();
}

function mockUnsupported(): never {
  throw new ApiError(
    501,
    "MOCK_UNSUPPORTED",
    "Rider deposits and payouts need the live API. Mock mode has no rider records.",
  );
}

// ---------------------------------------------------------------------------
// Deposits
// ---------------------------------------------------------------------------

export async function listRiderDeposits(
  params: { status?: RiderDepositFilter; page?: number; pageSize?: number } = {},
): Promise<AdminRiderDepositPage> {
  if (isMockMode()) {
    return { items: [], page: 1, pageSize: 25, total: 0, summary: { pending: 0, verified: 0, rejected: 0 } };
  }
  return http.get<AdminRiderDepositPage>(DEPOSITS, {
    query: { status: params.status, page: params.page, pageSize: params.pageSize },
  });
}

/**
 * `POST /admin/rider-deposits/:id/verify` — writes the deposit's `verified`
 * flip and its negative cash-ledger entry in one transaction. Money moves
 * (off the rider's balance), so it carries the operation's key.
 */
export async function verifyRiderDeposit(id: string, idempotencyKey: string): Promise<AdminRiderDeposit> {
  if (isMockMode()) return mockUnsupported();
  return http.post<AdminRiderDeposit>(`${DEPOSITS}/${encodeURIComponent(id)}/verify`, undefined, {
    idempotencyKey,
  });
}

/** `POST /admin/rider-deposits/:id/reject { reason }` — the reason reaches the rider verbatim. */
export async function rejectRiderDeposit(id: string, reason: string): Promise<AdminRiderDeposit> {
  if (isMockMode()) return mockUnsupported();
  return http.post<AdminRiderDeposit>(`${DEPOSITS}/${encodeURIComponent(id)}/reject`, { reason });
}

// ---------------------------------------------------------------------------
// Payouts
// ---------------------------------------------------------------------------

export async function listRiderPayouts(
  params: { status?: RiderPayoutFilter; page?: number; pageSize?: number } = {},
): Promise<AdminRiderPayoutPage> {
  if (isMockMode()) {
    return { items: [], page: 1, pageSize: 25, total: 0, summary: { pending: 0, paid: 0, rejected: 0 } };
  }
  return http.get<AdminRiderPayoutPage>(PAYOUTS, {
    query: { status: params.status, page: params.page, pageSize: params.pageSize },
  });
}

/**
 * The period and status of the newest 100 payouts of any status, for the
 * panel's early overlap warning before a generate run — **a courtesy: the
 * server decides** (S-4) and reports every rider it skips. `complete` is
 * false when more exist than were fetched, so the caller can say the look
 * was partial.
 *
 * A failed read throws. The caller treats that as "could not look" and says
 * so in the confirmation sentence rather than stopping the run, because the
 * server refuses a double payment on its own.
 */
export async function listRiderPayoutPeriods(): Promise<{ periods: RiderPayoutPeriod[]; complete: boolean }> {
  if (isMockMode()) return { periods: [], complete: true };
  const page = await http.get<AdminRiderPayoutPage>(PAYOUTS, {
    query: { status: "all", page: 1, pageSize: OVERLAP_CHECK_PAGE_SIZE },
  });
  return {
    periods: page.items.map(({ periodStart, periodEnd, status }) => ({ periodStart, periodEnd, status })),
    complete: page.total <= page.items.length,
  };
}

/**
 * `POST /admin/rider-payouts/generate` — one pending payout per approved
 * rider who earned something in the period, cash owed already deducted.
 * Answers 201 with `{ items, skipped }` (S-4): the payouts it **created**,
 * and every rider it passed over with the reason — a payout that already
 * exists for exactly this period, or one pending or paid that overlaps it.
 * A period that has not finished is a 400 whose sentence is shown as written.
 * Idempotent per rider and period on the server; the key is what makes a
 * *retry* of the same click safe.
 *
 * **A bare array is read as `{ items }`**: a server older than S-4 answers
 * the array, and throwing on `.items` *after* it had written payouts would
 * tell an operator "that failed" about a run that succeeded.
 */
export async function generateRiderPayouts(
  input: GenerateRiderPayoutsInput,
  idempotencyKey: string,
): Promise<GenerateRiderPayoutsResult> {
  if (isMockMode()) return mockUnsupported();
  const answer = await http.post<GenerateRiderPayoutsResult | AdminRiderPayout[]>(`${PAYOUTS}/generate`, input, {
    idempotencyKey,
  });
  if (Array.isArray(answer)) return { items: answer, skipped: [] };
  return { items: answer.items ?? [], skipped: answer.skipped ?? [] };
}

/**
 * `POST /admin/rider-payouts/:id/pay { reference }` — **records** a
 * settlement made outside the app; there is no payout provider and this
 * does not move money (M15). `reference` is the only link to the real
 * transfer; the server allows it to be absent, so a zero-net payout (no
 * transfer exists) can be closed without one.
 */
export async function payRiderPayout(
  id: string,
  reference: string | undefined,
  idempotencyKey: string,
): Promise<AdminRiderPayout> {
  if (isMockMode()) return mockUnsupported();
  return http.post<AdminRiderPayout>(
    `${PAYOUTS}/${encodeURIComponent(id)}/pay`,
    reference ? { reference } : undefined,
    { idempotencyKey },
  );
}

/** `POST /admin/rider-payouts/:id/reject { reason }` — puts the cash deduction back on the rider's balance. */
export async function rejectRiderPayout(id: string, reason: string): Promise<AdminRiderPayout> {
  if (isMockMode()) return mockUnsupported();
  return http.post<AdminRiderPayout>(`${PAYOUTS}/${encodeURIComponent(id)}/reject`, { reason });
}
