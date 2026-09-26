/**
 * Draft — requires legal review before public launch.
 *
 * (This banner is source-only. It is deliberately not rendered to riders.)
 *
 * "Delete your Homekrafted Rider account" — the public web page Google Play
 * requires beside the in-app path (`docs/RIDER-PLAY-LISTING.md` §6: "a web
 * link resource where users can request app account deletion and associated
 * data deletion", naming the app, stating the steps and the prerequisites and
 * disclosing what is kept). It is the page the Play Data safety form's
 * deletion-URL field points at, so it must exist and say only what is true.
 *
 * **Every sentence here restates something the product already says or does.**
 * Nothing is new, and that is the point:
 *
 * - The in-app path is the app's own: Account → Your data → Delete my account
 *   (`rider/app/(app)/(tabs)/account.tsx`, `rider/app/(app)/account/data.tsx`,
 *   `strings.ts` `data.*`).
 * - The prerequisites are the server's refusal sentences, clause for clause
 *   (`server/src/rider/deletion-request.ts#deletionRefusalSentence`): a
 *   delivery in progress; cash owed, or an account in credit; a cash deposit
 *   still being checked; a payout still waiting. The rupee amounts the server
 *   prints are left out — the agreement's rule is that the text names no
 *   amount (`rider-legal.spec.ts` fails the build on one).
 * - What follows is `RiderDeletionService.request`: offline at once, unanswered
 *   offers withdrawn, no going back online while the request stands
 *   (`RiderDutyService.setDuty`), an admin completes it
 *   (`AdminRidersService.deactivate`), and the rider can cancel until then.
 * - "Some records have to be kept" and "we will tell you which" are the
 *   privacy draft's §7 and the agreement's section 12, unchanged.
 * - The 30-day location trail is the one retention period any document may
 *   print, because `RiderLocationRetentionService` deletes on it
 *   (`PING_RETENTION_DAYS`; `rider-legal.spec.ts` reads the constant).
 *
 * **What this page must NOT say, and why — these are open decisions, not
 * gaps in the writing:**
 *
 * - **No timeline.** How fast a request is handled is undecided (§6 of the
 *   Play document: "TODO (counsel, owner)"). "Within N days" would be a promise
 *   nothing enforces.
 * - **No retention period other than the 30-day trail.** Which records the law
 *   makes us keep, and for how long, is counsel's answer; nothing deletes a
 *   proof photo or a KYC document on any schedule (`privacy.ts` header).
 * - **No identity-check procedure.** An erasure email is an account-takeover
 *   route, so how a person who cannot use the app is identified is an owner
 *   decision. The page asks for the phone number the account uses, *so that we
 *   can find it*, and promises no check either way.
 * - **No claim that anything is erased yet.** `deactivate` deletes and
 *   anonymises nothing and no erasure runbook exists
 *   (`docs/LAUNCH-READINESS.md` §0.5, `docs/RIDER-APP.md` §8 item 19). The page
 *   says a member of the team completes the request and that some records are
 *   kept — the privacy draft's wording — and stops there.
 *
 * Rules carried from the two documents (`agreement.ts`): no currency amount, no
 * "guarantee", no numeral that is not backed, tokens (`{{supportEmail}}`,
 * `{{grievanceEmail}}`, `{{legalName}}`) for the company's details, and no
 * hardcoded email address. The two link tokens (`{{deleteAccountLink}}`,
 * `{{privacyLink}}`) are how a sentence points at a page. Unlike the two
 * documents this page has **no version and no effective date**: nobody
 * accepts it, and printing a version would imply a consent record that does
 * not exist (`RiderPage`).
 */
import { h2, p, ul } from "./types";
import type { RiderInfoPage } from "./types";
import { RIDER_DELETE_ACCOUNT_PATH } from "./types";

export const RIDER_DELETE_ACCOUNT: RiderInfoPage = {
  slug: "delete-account",
  path: RIDER_DELETE_ACCOUNT_PATH,
  title: "Delete your Homekrafted Rider account",
  description:
    "How to ask Homekrafted to delete your delivery rider account and the data linked to it, in the Homekrafted Rider app or by email, and what happens next.",
  lead: "This page is for delivery riders who use the Homekrafted Rider app. It explains how to ask for your rider account, and the personal data linked to it, to be deleted. Homekrafted Rider is the delivery partner app of Homekrafted, which {{legalName}} operates.",
  blocks: [
    h2("1. Ask in the app"),
    p("In the Homekrafted Rider app:"),
    ul(
      "open the Account tab, then Your data;",
      "press Delete my account;",
      "if you want to, say why you are leaving (this is optional), and press Yes, request deletion.",
    ),
    p(
      "From the same screen you can also get a copy of your data before you ask. You can cancel the request there until a member of our team has completed it.",
    ),

    h2("2. Ask without the app"),
    p(
      "If you cannot use the app, for example because you have lost your phone, write to {{supportEmail}}. Say that you want your Homekrafted Rider account deleted, and give the phone number the account uses, so that we can find it.",
    ),

    h2("3. Before you ask"),
    p("We do not act on a request while any of these is open. The app tells you which one it is when you ask, and you can ask again once it is settled:"),
    ul(
      "you have a delivery in progress: finish it, or ask support to reassign it;",
      "you owe Homekrafted cash that you collected: deposit it, or let it come out of your next payout, so that your cash balance is nothing;",
      "your cash account is in credit after a deposit or a deduction: ask support to settle it;",
      "a cash deposit you sent is still being checked: wait for it to be confirmed;",
      "a payout is still waiting to be paid to you: wait until it has been sent.",
    ),

    h2("4. What happens after you ask"),
    ul(
      "You go offline straight away. You are not offered new deliveries and cannot go online while the request is open.",
      "A member of our team completes the request.",
      "Some records have to be kept for as long as the law requires. We will tell you which ones, and why.",
      "Until we have completed it, you can cancel the request in the app, in the same place, and ride again.",
    ),

    h2("5. What we keep"),
    p(
      "Some records cannot be erased on request because the law requires us to keep them. The {{privacyLink}} says what we collect about riders and how long we keep it.",
    ),
    p(
      "The trail of location points the app records while you are online or on a delivery is deleted automatically after 30 days, whether or not you ask us to delete your account.",
    ),

    h2("6. Questions and complaints"),
    p(
      "For any question about deleting your account, write to {{supportEmail}}. If you are not happy with how your request has been handled, write to {{grievanceEmail}}.",
    ),
  ],
};
