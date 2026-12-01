import type { AutoTopupRule, Wallet, WalletTransaction } from "@/lib/types";
import { defaultAutoTopupRule, wallet, walletTransactions } from "@/lib/data/wallet";
import { TOPUP_OPTIONS } from "@/lib/wallet/topup";
import { http, isMockMode } from "./http";

/** Wallet reads (M8.4a — real). `docs/API.md` "Wallet & Payments (M8.2)" — owner-scoped, server-authoritative; there's deliberately no bare top-up/pay/refund endpoint (see `WalletContext`). */

export async function getWallet(): Promise<Wallet> {
  if (isMockMode()) return wallet;
  return http.get<Wallet>("/wallet");
}

/** One page of the ledger, newest first. `nextCursor` is `null` on the last page. */
export interface TransactionPage {
  items: WalletTransaction[];
  nextCursor: string | null;
}

/**
 * A page of the wallet ledger — pass the previous page's `nextCursor` to
 * continue. This used to return the entire ledger on every wallet render,
 * for a screen that shows six rows.
 */
export async function getTransactions(cursor?: string): Promise<TransactionPage> {
  if (isMockMode()) return { items: walletTransactions, nextCursor: null };
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return http.get<TransactionPage>(`/wallet/transactions${query}`);
}

/**
 * Static amount-picker tiles — not itself a money-moving call, so it
 * stays client-side config. Read from `lib/wallet/topup.ts` rather than
 * `lib/data`: these are platform config, not a fixture, and the native
 * app cannot read the fixture module at all.
 */
export async function getTopupOptions(): Promise<number[]> {
  return [...TOPUP_OPTIONS];
}

export async function getAutoTopupRule(): Promise<AutoTopupRule> {
  if (isMockMode()) return defaultAutoTopupRule;
  return http.get<AutoTopupRule>("/wallet/auto-topup");
}

export interface AutoTopupPatch {
  enabled?: boolean;
  trigger?: AutoTopupRule["trigger"];
  thresholdAmount?: number;
  topupAmount?: number;
  paymentMethodRef?: string;
}

/** `PUT /wallet/auto-topup` — partial patch, upserts. */
export async function updateAutoTopupRule(patch: AutoTopupPatch): Promise<AutoTopupRule> {
  return http.put<AutoTopupRule>("/wallet/auto-topup", patch);
}

export interface RazorpayOrderResult {
  razorpayOrderId: string;
  amount: number;
  amountPaise: number;
  currency: string;
  keyId: string;
  mock: boolean;
}

/**
 * `POST /payments/razorpay/order` — opens a Razorpay order for either a
 * marketplace order (`purpose: "order"`, `orderId`) or a wallet top-up
 * (`purpose: "topup"`, `amount`). `mock: true` in the response means
 * `RAZORPAY_KEY_ID`/`_SECRET` are still `server/.env.example`'s
 * placeholders — see `lib/payments/razorpay.ts`'s file header.
 */
export async function createRazorpayOrder(
  input: { purpose: "order"; orderId: string } | { purpose: "topup"; amount: number },
): Promise<RazorpayOrderResult> {
  return http.post<RazorpayOrderResult>("/payments/razorpay/order", input);
}

export interface RazorpayVerifyResult {
  verified: true;
  /** `pending` = Razorpay authorised it but has not captured yet; the webhook finishes it. */
  status: "captured" | "pending";
  /**
   * `false` means the payment was captured but the order was **not** pending
   * any more (cancelled, or returned to the basket, before the money
   * arrived), so the server credited the buyer's wallet instead of applying
   * it to the order. Say so — a cancelled order beside a card debit reads as
   * money taken for nothing. Optional because a server older than the field
   * omits it, and an absent flag must read as "applied", never as "lost".
   */
  orderApplied?: boolean;
}

/**
 * `POST /payments/razorpay/verify` — hands Checkout's success values to the
 * server, which checks the signature and asks Razorpay whether the money
 * was captured before applying it. A refusal (`400` for a mismatch) is
 * thrown, never swallowed: it is the only explanation the buyer gets.
 */
export async function verifyRazorpayPayment(input: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<RazorpayVerifyResult> {
  return http.post<RazorpayVerifyResult>("/payments/razorpay/verify", input);
}

export interface PaymentsConfig {
  /** `false` when this deployment has no usable Razorpay keys — see the server's `PaymentsService.cardPaymentsEnabled`. */
  cardPaymentsEnabled: boolean;
}

/**
 * `GET /payments/razorpay/config` — whether a card/UPI payment can
 * complete here.
 *
 * Callers must check this **before offering the option**, not after
 * creating something that needs collecting. Opening Razorpay Checkout
 * against an unconfigured key does not fail loudly: the widget hides
 * itself and neither its success nor its dismiss callback ever fires, so
 * an awaited promise hangs and the SDK's scroll lock stays on the page.
 *
 * Fails **closed** — an unreachable API reads as "not available" rather
 * than routing a shopper into that hang.
 */
export async function getPaymentsConfig(): Promise<PaymentsConfig> {
  if (isMockMode()) return { cardPaymentsEnabled: true };
  return http
    .get<PaymentsConfig>("/payments/razorpay/config")
    .catch(() => ({ cardPaymentsEnabled: false }));
}
