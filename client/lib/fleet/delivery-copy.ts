import { cashToCollect, type CashChoice, type OverrideSubject } from "./delivery-override";

/**
 * The sentences that stand in front of an operator's buttons.
 *
 * **Each says what the button does *before* it** (the portal kit's
 * two-step rule), and each says only what the server's code actually does —
 * every clause below was read off `deliveries.service.ts`,
 * `delivery-jobs.service.ts` / `dispatch-guards.ts`,
 * `delivery-order-reconcile.service.ts`, `zones.service.ts` or
 * `dispatch.service.ts`, and the spec pins the clauses that are easy to
 * over-promise (the buyer being told, what marking delivered does to a
 * rider's cash, a cancelled delivery being final and never brought back). If
 * the server's behaviour changes, so does the sentence — it is not
 * decoration.
 */

/** "₹45", or "₹32.50" when the amount is not whole — a rider's pay is paise-precise, `formatCurrency` rounds to rupees. */
export function formatRupees(amount: number): string {
  const whole = Number.isInteger(amount);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * "₹35.50 (base ₹20, distance ₹15.50)" — the rider's pay for a job and what it
 * is made of, or `null` when the job carries no total yet. A wait or incentive
 * of zero is left out, not printed as "wait ₹0".
 */
export function payLine(pay: {
  basePay?: number;
  distancePay?: number;
  waitPay?: number;
  incentivePay?: number;
  totalPay?: number;
}): string | null {
  if (pay.totalPay === undefined) return null;
  const parts = [
    pay.basePay !== undefined ? `base ${formatRupees(pay.basePay)}` : undefined,
    pay.distancePay !== undefined ? `distance ${formatRupees(pay.distancePay)}` : undefined,
    pay.waitPay ? `wait ${formatRupees(pay.waitPay)}` : undefined,
    pay.incentivePay ? `incentive ${formatRupees(pay.incentivePay)}` : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? `${formatRupees(pay.totalPay)} (${parts.join(", ")})` : formatRupees(pay.totalPay);
}

export function reassignSentence(input: { riderName?: string; currentRiderName?: string }): string {
  const { riderName, currentRiderName } = input;
  if (riderName) {
    const loses = currentRiderName ? ` ${currentRiderName} no longer has it.` : "";
    return `This gives the delivery to ${riderName} directly. Any offer that is out is withdrawn, and it appears in their app as a delivery they have already accepted — they are not asked first.${loses}`;
  }
  const from = currentRiderName ? ` and takes it off ${currentRiderName}` : "";
  return `This withdraws any offer that is out${from}. The delivery goes back to “Waiting for a rider”, and is offered again only while automatic dispatch is on — otherwise it stays there until you assign it.`;
}

/**
 * **A parcel keeps a single delivery for good** (the `(order, kitchen,
 * address)` key), so once this one is cancelled nothing can send another rider
 * for it: creating a delivery for the same order and kitchen again is answered
 * with a 409 — "Delivery HKD-… for this parcel already ended as "cancelled"…" —
 * and reassigning a cancelled delivery is refused too (only unassigned,
 * offered, accepted and at-pickup deliveries can be reassigned). An earlier
 * version of this sentence said creating it again "brings this cancelled one
 * back"; the server now refuses exactly that.
 */
export function cancelSentence(): string {
  return "This withdraws any offer that is out and closes the delivery. It does not touch the order — cancel or refund that from the order’s own page. It is final for this parcel: a parcel keeps a single delivery, so creating one again for the same order and kitchen is refused, and no other rider can be sent for it from here.";
}

/**
 * What the create-a-delivery result says under the list of deliveries. The
 * route answers the existing delivery only while it is **live**; one that has
 * ended (delivered, failed, cancelled or returned) is refused with a sentence
 * and nothing is created, so "whatever state it is in" — this note's old
 * wording — was false for every ended state.
 */
export function existingDeliveryNote(): string {
  return "A parcel that already had a delivery still in progress shows that one instead of a new one. A parcel whose delivery has ended is refused, because a parcel keeps a single delivery for good.";
}

/** "Riya’s" — or "the rider’s" when the record carries no name to print. */
function riderPossessive(name: string | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? `${trimmed}’s` : "the rider’s";
}

/**
 * The strongest sentence on the delivery page — what marking it delivered by
 * hand sets off, **including what it does to the rider's cash balance**.
 *
 * Three cases, one per thing the server does (`overrideDeliver`):
 *
 * - **No cash to collect** (prepaid): the delivery and the order, nothing
 *   about cash.
 * - **Cash to collect and a rider holds it:** the operator chooses below, and
 *   the sentence says what each answer does — *collected* writes a
 *   cash-on-delivery collection of exactly the delivery's amount on the
 *   rider's ledger in the same step (their balance, which is what they owe
 *   Homekrafted, goes up); *not collected* writes nothing. The amount is never
 *   typed, so a rider who took a different sum is recorded as a cash
 *   adjustment, which the sentence says because that is where the operator
 *   goes next.
 * - **Cash to collect and nobody holds it:** there is no ledger to change and
 *   the server takes no answer, so the sentence says nothing is recorded
 *   rather than promising a balance that will not move.
 */
export function overrideSentence(input: OverrideSubject): string {
  const lead =
    "This marks the delivery delivered without the buyer’s delivery code and without a drop photo. If every other parcel on the order is delivered too, the order becomes delivered as well: the buyer is told, their return window starts and the kitchen’s payout is based on that moment.";
  const closing = "There is no undo here.";

  const cash = cashToCollect(input);
  if (cash === 0) return `${lead} ${closing}`;

  const amount = formatRupees(cash);
  if (!input.rider) {
    return `${lead} It has ${amount} to collect in cash, but no rider holds it, so nothing is recorded on any rider’s cash balance. ${closing}`;
  }

  const whose = riderPossessive(input.rider.name);
  const who = input.rider.name?.trim() || "the rider";
  return `${lead} It has ${amount} to collect in cash, so say below whether ${who} collected it. If yes, ${amount} is added to ${whose} cash balance — the cash they owe Homekrafted — in this same step. If no, their balance does not change. The amount is always the ${amount} this delivery was to collect; if they took a different amount, choose “No cash was collected” and record what they took as a cash adjustment on the rider. ${closing}`;
}

/** The question above the two choices. */
export function cashQuestion(amount: number): string {
  return `Did the rider collect the ${formatRupees(amount)} cash on delivery?`;
}

/**
 * The two answers, each with what it does to the rider's cash balance — said
 * at the choice as well as in the sentence above, because the radio is where
 * the decision is made. Labels are the brief's words; a hint that promised
 * more than the server does would be the very over-claim the spec exists to
 * stop.
 */
export function cashChoiceOptions(
  input: OverrideSubject,
): Array<{ value: CashChoice; label: string; hint: string }> {
  const amount = formatRupees(cashToCollect(input));
  const whose = riderPossessive(input.rider?.name);
  return [
    {
      value: "collected",
      label: `The rider collected ${amount} in cash`,
      hint: `Adds ${amount} to ${whose} cash balance.`,
    },
    {
      value: "not_collected",
      label: "No cash was collected",
      hint: `${whose.charAt(0).toUpperCase()}${whose.slice(1)} cash balance does not change.`,
    },
  ];
}

/**
 * What the page says once the delivery has been marked delivered — built from
 * the answer the server accepted, so the sentence says what was written and
 * not only that something was.
 */
export function overrideOutcome(input: OverrideSubject, choice: CashChoice | null): string {
  const done = "The delivery is marked delivered";
  if (input.rider && cashToCollect(input) > 0) {
    const amount = formatRupees(cashToCollect(input));
    const whose = riderPossessive(input.rider.name);
    if (choice === "collected") return `${done}, and ${amount} is added to ${whose} cash balance.`;
    if (choice === "not_collected") return `${done}. No cash was recorded, so ${whose} cash balance is unchanged.`;
  }
  return `${done}.`;
}

export function closeZoneSentence(zoneName: string): string {
  return `Closing ${zoneName} stops new riders choosing it when they apply and stops new deliveries being tagged with it. Riders who already have it as their home zone keep it and can still work. A delivery already tagged with it and still waiting goes on being offered to those riders, but no longer to riders who are only standing inside its circle. A kitchen that then falls in no open zone gets an untagged delivery, which is not held to a zone at all.`;
}

export function reopenZoneSentence(zoneName: string): string {
  return `${zoneName} is open again: new riders can choose it and new deliveries inside its circle are tagged with it.`;
}
