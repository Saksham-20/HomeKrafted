/**
 * The cash question on "Mark as delivered" (R4 round 4) — the decisions,
 * pure, so they are tested without a screen.
 *
 * **Why there is a question at all.** A rider's own `deliver` writes a
 * `cod_collected` ledger row when cash changed hands. An admin marking a
 * cash-on-delivery job delivered by hand used to write nothing, so ₹800 of
 * Homekrafted's money sat with a rider and on nobody's books: their cash
 * balance stayed 0, no payout deducted it and the deletion-request blocker
 * read 0. The server cannot know whether the rider took the cash (the buyer
 * lost their phone; somebody confirmed by call), so the admin says, and the
 * server **refuses with a 400** when the delivery has both a cash-on-delivery
 * amount and a rider and no answer was sent (`overrideDeliver` in
 * `server/src/admin/riders/deliveries.service.ts`).
 *
 * **The question is asked exactly where the server requires an answer, and
 * nowhere else.** A prepaid delivery has no cash to speak of. A cash delivery
 * that no rider holds has nobody whose ledger could change — the server takes
 * no answer there, and refuses a `true` ("There is no rider to record it
 * against") — so the screen says that instead of asking.
 *
 * **Nothing is preselected.** Either answer moves (or declines to move) money
 * on a person's ledger and cannot be undone from the screen, and a default of
 * "collected" writes a debt against a rider who never took the cash, while a
 * default of "not collected" leaves the platform's cash untracked — the very
 * bug this fixes. So "Mark it delivered" stays disabled until one is chosen.
 *
 * **Absent and `false` are different answers.** `undefined` means "there was
 * no question", `false` means "somebody said no cash changed hands"; the body
 * builder in `lib/api/admin-deliveries.ts` keeps them apart, and
 * `cashAnswerFor` below is what turns the screen's choice into one of them.
 *
 * No React, no clock, no network: this file is under `lib/`.
 */

/** The slice of a delivery the question reads — `AdminDeliveryDetail` satisfies it. */
export interface OverrideSubject {
  /** What the rider was to collect in cash, in rupees. Absent or 0 for a prepaid delivery. */
  codAmount?: number;
  /** Who holds the delivery. Absent when nobody does (waiting, or put back in the queue). */
  rider?: { name: string };
}

/** What the operator chose. There is no third value: "not chosen yet" is `null`, held by the screen. */
export type CashChoice = "collected" | "not_collected";

/**
 * The cash-on-delivery amount the delivery was to collect, in rupees — `0`
 * when there is none. Anything that is not a positive, finite number is none:
 * the server sends the amount as a JSON number and omits it for prepaid, but a
 * `0`, a `NaN` or a string from a future server must never read as cash.
 */
export function cashToCollect(subject: Pick<OverrideSubject, "codAmount">): number {
  const amount = subject.codAmount;
  return typeof amount === "number" && Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/**
 * Does this delivery need the "did the rider collect the cash?" answer before
 * it can be marked delivered? **True only for a delivery that has both a cash
 * amount and a rider** — the server's own condition, so the screen never asks
 * a question the server does not require and never skips one it does.
 */
export function needsCashAnswer(subject: OverrideSubject): boolean {
  return cashToCollect(subject) > 0 && Boolean(subject.rider);
}

/** The wire value for a choice: `true` (collected), `false` (not), or `undefined` for "nothing chosen". */
export function cashCollectedFor(choice: CashChoice | null): boolean | undefined {
  if (choice === "collected") return true;
  if (choice === "not_collected") return false;
  return undefined;
}

/**
 * What to send as `cashCollected` for this delivery and this choice.
 * `undefined` — leave the key out — unless the delivery needs an answer, so a
 * choice made against a delivery that has since stopped needing one (a stale
 * radio) can never be posted, and a prepaid delivery is never sent
 * `cashCollected: false` as though somebody had been asked.
 */
export function cashAnswerFor(subject: OverrideSubject, choice: CashChoice | null): boolean | undefined {
  return needsCashAnswer(subject) ? cashCollectedFor(choice) : undefined;
}

/**
 * May "Yes, mark it delivered" be pressed? The reason is required (the server
 * takes 1 to 500 characters), and so is the cash answer where the delivery
 * needs one.
 */
export function canConfirmOverride(input: {
  subject: OverrideSubject;
  choice: CashChoice | null;
  reason: string;
}): boolean {
  if (input.reason.trim() === "") return false;
  if (needsCashAnswer(input.subject) && input.choice === null) return false;
  return true;
}

/**
 * The refusals after which the right next move is to re-read the delivery, not
 * to press the button again. **409** is the ordinary one: it moved on
 * underneath the page. **400** is here too because, once the panel has asked
 * the right question, the only 400s this route can answer are the cash
 * answer disagreeing with the delivery — a rider assigned or taken off it
 * since the page loaded ("This delivery has ₹800.00 to collect in cash. Say
 * whether the rider collected the cash…", "There is no rider to record it
 * against…") — and both mean the page is stale. Offering a re-read beside a
 * 400 it did not cause is harmless; a screen that showed the sentence and no
 * way forward would strand somebody on the server's API wording.
 */
export const OVERRIDE_RELOAD_STATUSES: readonly number[] = [400, 409];

export function overrideNeedsReload(status: number): boolean {
  return OVERRIDE_RELOAD_STATUSES.includes(status);
}
