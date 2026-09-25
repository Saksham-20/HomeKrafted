/**
 * The seven things a rider can raise a ticket about, and the rules that
 * connect a screen to one of them.
 *
 * The server's list (`RIDER_SUPPORT_CATEGORIES`) is the authority; this
 * mirrors it by value and `test/support.spec.tsx` pins that every one has a
 * label in English and Hindi — the two languages every string in the app is
 * held to (`test/i18n.spec.ts`). The app also ships Punjabi, but that spec
 * requires it only of the onboarding and job-flow strings, and these labels
 * have no `pa` entry: a Punjabi rider sees them in English through
 * `translate()`'s fallback until somebody writes them.
 *
 * A category is what routes a ticket to the right person on the admin side,
 * so a screen that already knows what the rider is stuck on opens the form
 * with it chosen — making them re-say it is the friction that turns a ticket
 * into a phone call.
 */
import type { StringKey } from "@/i18n/strings";
import type { SupportCategory, SupportTicketStatus } from "@/api/types";

export const SUPPORT_CATEGORIES: readonly SupportCategory[] = [
  "payout",
  "cash_deposit",
  "order_problem",
  "app_problem",
  "safety_accident",
  "account_documents",
  "other",
];

export const CATEGORY_LABEL_KEY: Record<SupportCategory, StringKey> = {
  payout: "support.category.payout",
  cash_deposit: "support.category.cash_deposit",
  order_problem: "support.category.order_problem",
  app_problem: "support.category.app_problem",
  safety_accident: "support.category.safety_accident",
  account_documents: "support.category.account_documents",
  other: "support.category.other",
};

/**
 * The subject line an admin reads in the queue. Always English, whatever
 * language the rider's app is in — it is written for the person triaging,
 * and a queue of subjects in three scripts is not one they can scan.
 */
const CATEGORY_SUBJECT: Record<SupportCategory, string> = {
  payout: "Payout or earnings",
  cash_deposit: "Cash or a deposit",
  order_problem: "Problem with an order",
  app_problem: "App problem",
  safety_accident: "Safety or accident",
  account_documents: "Account or documents",
  other: "Something else",
};

export function isSupportCategory(value: unknown): value is SupportCategory {
  return typeof value === "string" && (SUPPORT_CATEGORIES as readonly string[]).includes(value);
}

/**
 * A route param is a string, an array of them, or absent, and comes from a
 * link — so an unknown value is "no preselection", never a category the
 * server would refuse.
 */
export function parseSupportCategory(raw: string | string[] | undefined): SupportCategory | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return isSupportCategory(value) ? value : undefined;
}

/** The server's ceiling on `subject`. */
export const SUBJECT_MAX = 200;

/**
 * "Cash or a deposit: I paid ₹500 at 4 pm and it still shows as owed" —
 * the category, then the first line of what the rider wrote. Riders type
 * one message, not a subject and a message; the first line of the message
 * is the subject a person would have written anyway.
 */
export function deriveSubject(category: SupportCategory, message: string): string {
  const firstLine = message.trim().split(/\r?\n/, 1)[0]?.trim() ?? "";
  const head = CATEGORY_SUBJECT[category];
  const subject = firstLine ? `${head}: ${firstLine}` : head;
  return subject.length > SUBJECT_MAX ? `${subject.slice(0, SUBJECT_MAX - 1).trimEnd()}…` : subject;
}

/** Which screen opens the form with which category. One place, so a screen cannot pick one the others do not. */
export const SUPPORT_ENTRY_CATEGORY = {
  cash: "cash_deposit",
  earnings: "payout",
  sos: "safety_accident",
  changeRequest: "account_documents",
  closedAccount: "account_documents",
} as const satisfies Record<string, SupportCategory>;

export type SupportEntry = keyof typeof SUPPORT_ENTRY_CATEGORY;

/** The `router.push` target for the new-ticket form, with the category chosen when the entry point knows it. */
export function newTicketHref(entry?: SupportEntry): { pathname: "/account/tickets/new"; params: { category?: SupportCategory } } {
  return {
    pathname: "/account/tickets/new",
    params: entry ? { category: SUPPORT_ENTRY_CATEGORY[entry] } : {},
  };
}

const STATUS_LABEL_KEY: Record<SupportTicketStatus, StringKey> = {
  open: "support.status.open",
  "in-progress": "support.status.in-progress",
  resolved: "support.status.resolved",
  closed: "support.status.closed",
};

/**
 * A ticket's status in the rider's language. The server owns the set, and
 * a status it adds tomorrow must not crash a screen that has no string
 * for it — `translate()` indexes the table directly — so an unknown one
 * is shown as the server wrote it.
 */
export function ticketStatusText(status: string, t: (key: StringKey) => string): string {
  const key = (STATUS_LABEL_KEY as Record<string, StringKey | undefined>)[status];
  return key ? t(key) : status;
}

/** A category the server sent (any string, or null) in the rider's language; `null` when there is nothing to say. */
export function categoryText(category: string | null | undefined, t: (key: StringKey) => string): string | null {
  return isSupportCategory(category) ? t(CATEGORY_LABEL_KEY[category]) : null;
}
