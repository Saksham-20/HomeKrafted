/**
 * Waiting for money to actually be in the wallet.
 *
 * The web gets this one wrong in a way that is easy to copy:
 * `WalletContext.topUp` resolves when Razorpay's SDK reports success, and
 * `WalletClient` then shows "Added ₹500 to your wallet". The credit is
 * the `payment.captured` webhook's, which may not have landed — so that
 * sentence is a claim the client cannot make.
 */
import { TOPUP_ATTEMPTS, confirmTopup } from "@/wallet/confirm-topup";
import { POLL_FLOOR_MS } from "@/query/client";

const mockGetWallet = jest.fn();
jest.mock("@shared/api/wallet", () => ({ getWallet: () => mockGetWallet() }));

const mockReport = jest.fn();
jest.mock("@/platform/reporter", () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));

function recordingSleep(waits: number[]) {
  return async (ms: number) => {
    waits.push(ms);
  };
}

beforeEach(() => {
  mockGetWallet.mockReset();
  mockReport.mockReset();
});

test("reads once immediately and reports the balance the server gave", async () => {
  const waits: number[] = [];
  mockGetWallet.mockResolvedValueOnce({ balance: 1500 });

  await expect(confirmTopup(1000, TOPUP_ATTEMPTS, recordingSleep(waits))).resolves.toEqual({
    credited: true,
    balance: 1500,
  });
  expect(waits).toEqual([]);
});

test("compares against the balance from before, not an expected total", async () => {
  // The bonus is the server's arithmetic and a second top-up could land in
  // the same window. "It went up" is the only thing a client can check
  // without inventing a number — and 1000 + 500 + a 3% bonus is exactly
  // the sum that would be wrong.
  const waits: number[] = [];
  mockGetWallet.mockResolvedValueOnce({ balance: 1501 });

  const result = await confirmTopup(1000, TOPUP_ATTEMPTS, recordingSleep(waits));
  expect(result.credited).toBe(true);
  expect(result.balance).toBe(1501);
});

test("never repeats faster than the carrier NAT allows", async () => {
  const waits: number[] = [];
  mockGetWallet.mockResolvedValue({ balance: 1000 });

  await confirmTopup(1000, TOPUP_ATTEMPTS, recordingSleep(waits));

  expect(mockGetWallet).toHaveBeenCalledTimes(TOPUP_ATTEMPTS + 1);
  for (const wait of waits) expect(wait).toBeGreaterThanOrEqual(POLL_FLOOR_MS);
});

test("an unmoved balance is 'still confirming', never a failed top-up", async () => {
  // The charge may well have gone through; what we know is that we cannot
  // see it yet. Saying it failed invites a second payment.
  const waits: number[] = [];
  mockGetWallet.mockResolvedValue({ balance: 1000 });

  await expect(confirmTopup(1000, TOPUP_ATTEMPTS, recordingSleep(waits))).resolves.toEqual({
    credited: false,
    balance: 1000,
  });
});

test("a read that throws does not take the screen down after a charge", async () => {
  const waits: number[] = [];
  mockGetWallet.mockRejectedValue(new Error("boom"));

  await expect(confirmTopup(1000, TOPUP_ATTEMPTS, recordingSleep(waits))).resolves.toEqual({
    credited: false,
    balance: 1000,
  });
  expect(mockReport).toHaveBeenCalled();
});

test("a balance that went DOWN is not a credit", async () => {
  // A concurrent order paid from the wallet. Strictly greater, never
  // "different from before".
  const waits: number[] = [];
  mockGetWallet.mockResolvedValue({ balance: 400 });

  const result = await confirmTopup(1000, TOPUP_ATTEMPTS, recordingSleep(waits));
  expect(result.credited).toBe(false);
});
