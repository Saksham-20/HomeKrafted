/**
 * `GET /rider/cash`, `POST /rider/cash/deposits`, `PUT /rider/settlement-mode`
 * — R3 (docs/RIDER-APP.md §10). See the "R3 contract — reconcile" block in
 * `./types.ts`: no `server/src/rider/rider-cash*` controller existed when
 * this was written, so these paths and shapes are the documented contract,
 * not a confirmed one. Reconcile before shipping past a developer's
 * machine.
 */
import { http } from "./http";
import type {
  CashSummary,
  CreateDepositRequest,
  DepositResult,
  SettlementModeRequest,
  SettlementModeResponse,
} from "./types";

/** `page` only ever affects `entries` — `balance`/`limit`/`codBlocked`/`pendingDeposits`/`companyUpiId` are the same on every page. */
export function getCash(page = 1): Promise<CashSummary> {
  return http.get<CashSummary>("/rider/cash", { query: { page } });
}

/** Refused (400/409) with a sentence — a duplicate UTR, an amount over the current balance, or a bad UPI RRN shape all come back through `ApiError.message`, shown verbatim (never queued: CLAUDE.md M36, "a write that reports nothing has discarded the only explanation anybody was going to get"). */
export function createDeposit(body: CreateDepositRequest): Promise<DepositResult> {
  return http.post<DepositResult>("/rider/cash/deposits", body);
}

export function setSettlementMode(body: SettlementModeRequest): Promise<SettlementModeResponse> {
  return http.put<SettlementModeResponse>("/rider/settlement-mode", body);
}
