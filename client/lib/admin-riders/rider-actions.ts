import type { MaybeStamp, RiderStatus } from "@/lib/types/rider-admin";
import { hasStamp } from "./riders-queue";

/**
 * What an admin may do to a rider, and the sentence that says what it
 * does — before the button that does it (the portal kit's inline
 * two-step). Pure, so the words are pinned by a spec and the screen only
 * places them.
 *
 * The server is the gate for every transition (`AdminRidersService`'s
 * guarded `updateMany`s); this decides only what to *offer*. A drift costs
 * a button that answers 409 with a sentence, never a wrong state.
 */

export type RiderDecision = "approve" | "reject" | "suspend" | "reinstate" | "deactivate";

/** The reason cap in `ReasonDto` (`@MaxLength(500)`). */
export const REASON_MAX = 500;

/**
 * Which decisions the current status leaves open, in the order they read.
 *
 * **The one rule for Deactivate, mirrored from the server**
 * (`AdminRidersService#canDeactivate`): it is always open for an approved or
 * suspended rider (ending an engagement, on any grounds), and open for
 * anybody else **only when they have asked to close their account**
 * (`deletionRequested`). A deletion request may be filed in any status, and
 * Deactivate is the only action that answers one — without it an applicant's
 * request sat in the Deletion requested view for ever with nothing on the
 * screen able to close it. A deactivated rider is closed already.
 *
 * Everything that asks "is Deactivate here" — the buttons, the words beside
 * them, the notice above them — asks this function, so there is one list and
 * not two that can disagree.
 */
export function decisionsFor(status: RiderStatus, deletionRequested = false): RiderDecision[] {
  const closeRequest: RiderDecision[] = deletionRequested ? ["deactivate"] : [];
  switch (status) {
    case "under_review":
      return ["approve", "reject", ...closeRequest];
    case "approved":
      return ["suspend", "deactivate"];
    case "suspended":
      return ["reinstate", "deactivate"];
    // Nobody is waiting on an application that has not been submitted, and a
    // rejected one is closed — unless the rider has asked to leave.
    case "applied":
    case "rejected":
      return closeRequest;
    case "deactivated":
      return [];
  }
}

/** Said where the buttons would be, when the status leaves nothing to decide. */
export function noDecisionCopy(status: RiderStatus, deletionRequested = false): string {
  if (decisionsFor(status, deletionRequested).length > 0) return "";
  switch (status) {
    case "applied":
      return "This rider hasn't submitted their application yet, so there is nothing to decide.";
    case "rejected":
      return "This application was rejected. There is nothing further to do from this screen.";
    case "deactivated":
      return "This rider has left the platform. There is nothing further to do from this screen.";
    case "under_review":
    case "approved":
    case "suspended":
      return "";
  }
}

/**
 * Whether the rider was ever approved to ride — approved or suspended now, or
 * carrying an approval date from before. This is what the server asks when it
 * decides whether deactivating stamps `exitedAt` (`approvedAt ? now : null`):
 * that date is the gig-worker registry's exit date, and there is nothing to
 * report about somebody who was never onboarded.
 */
export function wasEverApproved(rider: { status: RiderStatus; approvedAt?: MaybeStamp }): boolean {
  return rider.status === "approved" || rider.status === "suspended" || hasStamp(rider.approvedAt);
}

/** Optional context that changes what a Deactivate sentence may truthfully say. */
export interface DeactivateContext {
  /** True for a rider who never rode: closing them ends no engagement and leaves `exitedAt` empty. */
  neverApproved?: boolean;
}

/** Reject, suspend and deactivate carry a reason the rider is sent word for word. */
export function decisionNeedsReason(decision: RiderDecision): boolean {
  return decision === "reject" || decision === "suspend" || decision === "deactivate";
}

/** The button that opens the two-step. */
export function decisionButtonLabel(decision: RiderDecision): string {
  switch (decision) {
    case "approve":
      return "Approve";
    case "reject":
      return "Reject";
    case "suspend":
      return "Suspend";
    case "reinstate":
      return "Reinstate";
    case "deactivate":
      return "Deactivate";
  }
}

/** The button that does it — names the act and the person, so a second look is a real one. */
export function decisionConfirmLabel(decision: RiderDecision, name: string): string {
  switch (decision) {
    case "approve":
      return `Approve ${name}`;
    case "reject":
      return `Reject ${name}'s application`;
    case "suspend":
      return `Suspend ${name}`;
    case "reinstate":
      return `Reinstate ${name}`;
    case "deactivate":
      return `Deactivate ${name}`;
  }
}

/**
 * The sentence shown **before** the confirm button: exactly what happens,
 * and — for deactivate — what does not.
 */
export function decisionSentence(decision: RiderDecision, name: string, context: DeactivateContext = {}): string {
  switch (decision) {
    case "approve":
      return `Approving ${name} lets them go online and take deliveries, and sends them a message. Every required document has to be approved first.`;
    case "reject":
      return `Rejecting ${name}'s application sends them the reason you write below, word for word. It closes this application.`;
    case "suspend":
      return `Suspending ${name} takes them offline now and stops them going online again. They are sent the reason you write below, word for word. You can reinstate them later.`;
    case "reinstate":
      return `Reinstating ${name} lets them go online again and sends them a message.`;
    case "deactivate":
      if (context.neverApproved) {
        return `Deactivating ${name} closes their deletion request. They were never approved to ride, so there is no engagement to end: they go offline, any outstanding delivery offers are cancelled and they are signed out everywhere. They are sent the reason you write below, word for word. The “Left the platform” date stays empty — there is no exit to report to the gig-worker portal. It is refused while they have a delivery in flight. It does not delete or anonymise anything they submitted.`;
      }
      return `Deactivating ${name} ends their time as a rider: they go offline, their outstanding delivery offers are cancelled and they are signed out everywhere. They are sent the reason you write below, word for word. It is refused while they have a delivery in flight. It settles nothing — cash they owe and payouts still to be paid stay on their record, so check the Cash section first. It does not delete or anonymise anything they submitted.`;
  }
}

/** The outcome line announced after the server says yes. */
export function decisionDoneSentence(decision: RiderDecision, name: string, context: DeactivateContext = {}): string {
  switch (decision) {
    case "approve":
      return `${name} is approved.`;
    case "reject":
      return `${name}'s application is rejected.`;
    case "suspend":
      return `${name} is suspended and offline.`;
    case "reinstate":
      return `${name} is reinstated.`;
    case "deactivate":
      return context.neverApproved
        ? `${name}'s deletion request is closed: they are deactivated and signed out. Nothing was deleted.`
        : `${name} is deactivated and signed out.`;
  }
}

/**
 * The label above the reason box — says who reads it, because that is what
 * makes people write it well. **Every reason that reaches this box is sent to
 * the rider as written**: the server's deactivate handler notifies them with
 * `dto.reason` as the body, exactly as reject and suspend do — so a deactivate
 * label that said "kept on the record" would invite an internal note written
 * for staff to land in a rider's inbox. It is also kept as the status note.
 */
export function reasonLabel(decision: RiderDecision): string {
  return decision === "deactivate"
    ? "Reason (kept on the record, and sent to the rider as written)"
    : "Reason (sent to the rider as written)";
}

/** `null` when the reason is usable, otherwise the sentence saying what to fix. */
export function checkReason(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return "Write a reason — it is required.";
  if (trimmed.length > REASON_MAX) {
    return `Keep the reason under ${REASON_MAX} characters — it is ${trimmed.length} now.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

/** What rejecting a document does, said before the button. */
export function documentRejectSentence(documentLabel: string, name: string): string {
  return `Rejecting “${documentLabel}” sends ${name} the reason you write below, word for word, so they know what to upload again.`;
}

// ---------------------------------------------------------------------------
// Compliance
// ---------------------------------------------------------------------------

/** What stamping the gig-worker portal date does — it has no undo on this screen. */
export function govRegisteredSentence(name: string): string {
  return `This records today as the date you reported ${name} to the government gig-worker portal. It can't be undone from this screen.`;
}

/** The heading of the deletion notice; `dateLabel` is already formatted by the caller. */
export function deletionNoticeTitle(dateLabel: string): string {
  return `Deletion requested on ${dateLabel}`;
}

/**
 * What the request means and what deactivating does not do. Nothing on
 * this screen deletes data, and the sentence says so: statutory retention
 * needs a lawyer's procedure, not a button.
 *
 * **It points at Deactivate exactly when Deactivate is offered** — and since
 * the server started accepting Deactivate for a rider who asked to leave in
 * any status, that is every status but `deactivated`, so the body is chosen by
 * asking `decisionsFor(status, true)`, the one place that says what is
 * offered, rather than by a second list of statuses here. This notice is only
 * shown when a request exists, hence the `true`.
 *
 * `neverApproved` says the rider never rode (the caller has `approvedAt`;
 * the status alone cannot tell a rejected first application from a rider who
 * was approved once). It defaults to what the status implies.
 */
export function deletionNoticeBody(
  status: RiderStatus,
  neverApproved: boolean = status === "applied" || status === "under_review" || status === "rejected",
): string[] {
  if (status === "deactivated") {
    return [
      "This rider asked for their account and data to be deleted, and the account is deactivated.",
      "Deactivating did not delete or anonymise anything. Records the law asks us to keep need a lawyer's procedure, and nothing on this screen removes them.",
    ];
  }
  const asked = "This rider asked for their account and data to be deleted, and was taken offline when they asked.";
  if (neverApproved) {
    return [
      asked,
      "They were never approved to ride, so there is no engagement to end. Deactivating them (under Decision) closes the request: they are signed out and your reason is sent to them. The “Left the platform” date stays empty, because there is no exit to report to the gig-worker portal. It does not delete or anonymise anything: records the law asks us to keep need a lawyer's procedure, and nothing on this screen removes them.",
    ];
  }
  return [
    asked,
    "Deactivating them (under Decision) ends their time as a rider and signs them out. It does not delete or anonymise anything: records the law asks us to keep need a lawyer's procedure, and nothing on this screen removes them.",
    "It also settles nothing. Check the Cash section first: cash they still owe, deposits waiting to be verified and payouts not yet paid are listed there.",
  ];
}

// ---------------------------------------------------------------------------
// Cash
// ---------------------------------------------------------------------------

export type CashDirection = "add" | "reduce";

/** The `note` cap in `CashAdjustmentDto`. */
export const CASH_NOTE_MAX = 500;

/** `PATCH .../cash-limit`'s bounds (`SetCashLimitDto`: 0–20000). */
export const CASH_LIMIT_MAX = 20000;

export type ParsedAmount = { ok: true; value: number } | { ok: false; error: string };

/**
 * A rupee amount typed by a person: digits, at most two decimals, no
 * sign, no separators. Never arithmetic on it — the only thing done to
 * the number afterwards is negating it, which is exact.
 *
 * At most ten whole digits because the ledger column is `Decimal(12, 2)`:
 * anything longer would be a 500 from the database, not a sentence.
 */
export function parseRupees(text: string): ParsedAmount {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, error: "Enter an amount." };
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(trimmed)) {
    return {
      ok: false,
      error: "Use digits with at most two decimals, like 250 or 250.50. No sign and no commas.",
    };
  }
  const value = Number(trimmed);
  if (value <= 0) return { ok: false, error: "The amount has to be more than zero." };
  return { ok: true, value };
}

/**
 * The signed number the server takes. The screen asks in words ("add to
 * what they owe" / "reduce what they owe") instead of asking somebody to
 * type a minus sign, because the sign convention is exactly what a
 * hurried operator gets backwards: positive adds to what the rider owes.
 */
export function signedAdjustment(direction: CashDirection, text: string): ParsedAmount {
  const parsed = parseRupees(text);
  if (!parsed.ok) return parsed;
  return { ok: true, value: direction === "add" ? parsed.value : -parsed.value };
}

/** `null` when the note is usable. It is required, and it reaches the rider verbatim. */
export function checkCashNote(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return "Write a note — it is required, and the rider is sent it as written.";
  if (trimmed.length > CASH_NOTE_MAX) {
    return `Keep the note under ${CASH_NOTE_MAX} characters — it is ${trimmed.length} now.`;
  }
  return null;
}

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Two decimals, always: a ledger figure must not round paise away (`formatCurrency` does). */
export function formatRupees(amount: number): string {
  return rupees.format(amount);
}

/** The sentence before "Confirm adjustment": the exact figure, in words, and who reads the note. */
export function adjustmentSentence(amount: number, name: string, note: string): string {
  const figure = formatRupees(Math.abs(amount));
  const act =
    amount > 0
      ? `adds ${figure} to what ${name} owes`
      : `takes ${figure} off what ${name} owes`;
  return `This ${act}. It is written to their cash ledger and can't be edited afterwards — only offset by another adjustment. They are sent your note, word for word: “${note.trim()}”`;
}

/** The outcome line announced after the ledger row is written. */
export function adjustmentDoneSentence(amount: number, name: string): string {
  const figure = formatRupees(Math.abs(amount));
  return amount > 0
    ? `Added ${figure} to what ${name} owes.`
    : `Took ${figure} off what ${name} owes.`;
}

/** `PATCH .../cash-limit`: whole or two-decimal rupees between 0 and the server's ceiling. */
export function parseCashLimit(text: string): ParsedAmount {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, error: "Enter a limit." };
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(trimmed)) {
    return { ok: false, error: "Use digits with at most two decimals, like 1500. No sign and no commas." };
  }
  const value = Number(trimmed);
  if (value > CASH_LIMIT_MAX) {
    return { ok: false, error: `The limit can't be more than ${formatRupees(CASH_LIMIT_MAX)}.` };
  }
  return { ok: true, value };
}

/** How a settlement mode reads on the cash panel. */
export function settlementLabel(mode: "deduct_from_payout" | "deposit"): string {
  return mode === "deposit" ? "Rider deposits cash by UPI" : "Deducted from their payout";
}
