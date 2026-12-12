/**
 * Waiting for money to actually be in the wallet.
 *
 * Same rule as `payments/confirm-payment.ts`, and it is worth stating
 * separately because the web gets this one wrong in a way that is easy to
 * copy. `WalletContext.topUp` resolves after Razorpay's SDK reports
 * success, and `WalletClient` then shows **"Added ₹500 to your wallet"**.
 * The credit is applied by the `payment.captured` **webhook**, which may
 * not have landed — so that sentence is a claim the client cannot make.
 *
 * What we can say honestly is one of two things: the balance went up (we
 * saw it), or we are still confirming. This answers which.
 *
 * The floor is the query policy's, for the carrier-NAT reason in
 * `query/client.ts`, and the first read is immediate because a webhook
 * usually lands in a second or two.
 *
 * **Compares against the balance from before the sheet opened**, not
 * against an expected total. The bonus is the server's arithmetic and a
 * second top-up could land in the same window; "it went up" is the only
 * thing a client can check without inventing a number.
 */
import { getWallet } from "@shared/api/wallet";

import { POLL_FLOOR_MS } from "@/query/client";
import { reportError } from "@/platform/reporter";

/** Four reads over ~90 seconds — long enough for a queued webhook, short enough to watch. */
export const TOPUP_ATTEMPTS = 3;

export interface TopupConfirmation {
  /** We saw the balance rise. */
  credited: boolean;
  /** The latest balance we managed to read, or the one we started with. */
  balance: number;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Never throws. It runs after a charge has been made, and a screen that
 * throws there tells somebody their money vanished.
 */
export async function confirmTopup(
  balanceBefore: number,
  attempts: number = TOPUP_ATTEMPTS,
  sleep: (ms: number) => Promise<void> = wait,
): Promise<TopupConfirmation> {
  let balance = balanceBefore;

  for (let attempt = 0; attempt <= attempts; attempt += 1) {
    if (attempt > 0) await sleep(POLL_FLOOR_MS);
    try {
      const wallet = await getWallet();
      balance = wallet.balance;
      if (wallet.balance > balanceBefore) return { credited: true, balance: wallet.balance };
    } catch (cause) {
      // A read that fails is "we could not tell", the same as a balance
      // that has not moved yet. Reported, never surfaced as a failed
      // top-up — the charge may well have gone through.
      reportError(cause, { where: "wallet.confirmTopup" });
    }
  }

  return { credited: false, balance };
}
