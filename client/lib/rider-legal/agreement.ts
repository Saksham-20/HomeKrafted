/**
 * Draft — requires legal review before public launch.
 *
 * (This banner is source-only. It is deliberately not rendered to riders.)
 *
 * The Rider Agreement. Drafted from `docs/RIDER-APP.md` §7 and from what the
 * product actually does — every sentence below describes a rule the server
 * or the app enforces today, or defers to the app for the number.
 *
 * **Rules for editing this file, all of them learned on the client's own
 * policy pages:**
 *
 * - **No figure that is a business setting.** The per-delivery fee, the
 *   payout day, the cash limit, the deposit period and the offer timeout
 *   are `PlatformSettings` values an admin edits without a deploy, so the
 *   text says "the fee schedule shown in the app" and lets the app carry
 *   the number. A rupee amount typed here would be wrong the first time
 *   somebody changes the setting. `rider-legal.spec.ts` fails the build on
 *   a currency amount and on any numeral that is not on its sourced list.
 * - **No claim the product does not back.** No insurance partner, no
 *   promised earnings, no "guarantee", no invented registration number.
 * - **Tokens, not literals, for the company's own details** —
 *   `{{legalName}}`, `{{supportEmail}}`, `{{grievanceEmail}}`, resolved from
 *   `lib/legal.ts`; a detail that is still a placeholder renders "not
 *   published yet". The officer block does the same for the grievance
 *   officer's name, phone and the registered office.
 * - **Bump `versions.ts` when the wording changes.** A rider's acceptance is
 *   recorded against that string.
 */
import { h2, lines, officer, p, ul } from "./types";
import type { RiderLegalDoc } from "./types";
import { RIDER_AGREEMENT_VERSION, RIDER_LEGAL_EFFECTIVE_DATE } from "./versions";

export const RIDER_AGREEMENT: RiderLegalDoc = {
  slug: "agreement",
  path: "/rider/terms",
  title: "Rider Agreement",
  description:
    "How delivery riders and Homekrafted work together: independent status, cash collected, payouts, safety, deactivation and your rights.",
  lead: "This agreement sets out how you and Homekrafted work together when you deliver orders with the Homekrafted Rider app. Read it before you accept it in the app. You can come back to it here at any time.",
  version: RIDER_AGREEMENT_VERSION,
  effectiveDate: RIDER_LEGAL_EFFECTIVE_DATE,
  blocks: [
    h2("1. Who this agreement is between"),
    p(
      "This agreement is between you (the “rider”) and {{legalName}}, which operates Homekrafted (“Homekrafted”, “we”, “us”). When you accept it in the app, the app records which version you accepted and when.",
    ),

    h2("2. You ride as an independent partner"),
    ul(
      "You deliver orders as an independent contractor. This agreement does not make you an employee, worker or agent of Homekrafted.",
      "You decide when to go online and whether to accept an offer. You can go offline at any time you are not in the middle of a delivery.",
      "You use your own vehicle and your own phone, and you pay for your own fuel, phone data and vehicle costs.",
      "You are responsible for tax on what you earn, except where the law requires us to deduct it (see section 8).",
    ),

    h2("3. Who can ride"),
    p("To ride with Homekrafted you must:"),
    ul(
      "be 18 or older;",
      "ride your own bicycle, e-bike, scooter or motorcycle;",
      "if you ride a scooter or motorcycle, hold a valid driving licence and have the registration and insurance for that vehicle that the law requires;",
      "wear a helmet whenever the law says you must;",
      "give us details and documents that are true, current and your own.",
    ),
    p(
      "If any of this stops being true, tell us in the app and stop taking deliveries until it is put right.",
    ),

    h2("4. Checks before you start"),
    ul(
      "Before you can take deliveries, we review your details and documents. You confirm your agreement to this check separately in the app.",
      "If we reject a document, the app tells you the reason so you can put it right and send it again.",
      "We may ask you to be checked again, for example when you change your vehicle or your bank details.",
      "We may decide not to approve an application.",
    ),

    h2("5. Taking and completing deliveries"),
    ul(
      "Offers reach you one at a time. You have a short time, shown on the offer, to accept or decline it. If you do not answer in time, the offer moves on to another rider.",
      "The offer shows the pickup and drop areas, the pay, and any cash you would collect. The kitchen’s address is shown to you once you accept, and the buyer’s address and phone number once you have collected the order.",
      "Use the kitchen’s and the buyer’s details only to complete that delivery. Do not save them, share them or use them for anything else, and do not contact a buyer about anything else.",
      "At pickup and at drop-off, the app asks you to be at the place and to take a photo with your phone’s camera. The photo must show the real parcel and the real place. You cannot choose a photo from your gallery.",
      "At drop-off, the buyer reads out a 4-digit delivery code and you type in what they tell you. The code is never shown in your app. Do not ask for it early, and do not complete a delivery without it. After repeated wrong codes, the delivery is locked and goes to Homekrafted support.",
      "If you cannot reach the buyer, follow the steps in the app: call, wait, then mark the buyer as unavailable with a photo. Support then decides what happens to the order.",
      "If you cannot finish a delivery you have accepted, tell Homekrafted support in the app straight away.",
    ),

    h2("6. Handling food and parcels"),
    ul(
      "Carry every order in a clean, closed bag or box.",
      "Never open, taste, swap or tamper with an order.",
      "If a package is open, leaking or damaged when you collect it, tell the kitchen and Homekrafted support before you leave.",
      "Follow any food-safety instructions the kitchen or the app gives you.",
    ),

    h2("7. Cash you collect belongs to Homekrafted"),
    p("Some orders are paid in cash. This is how cash works:"),
    ul(
      "Cash you collect from a buyer is not your earning. You hold it for Homekrafted until you settle it, and you must not use it for anything else.",
      "Every amount you collect is recorded on your account as an entry in a ledger. The balance shown in the app is what you currently owe.",
      "You settle in one of two ways, and you choose in the app. Either we deduct the balance from your next payout, which is how it works unless you change it, or you deposit it yourself by UPI to the account shown in the app and enter the payment reference. We check every deposit before it reduces your balance.",
      "If you choose to deposit, cash you have not deposited within the period notified in the app is deducted from your payout instead.",
      "Homekrafted sets a cash limit for your account and shows it in the app. While your balance is above the limit, you are not offered cash orders. You can still be offered prepaid orders. Settling the balance brings you back under the limit.",
      "If your payout is smaller than what you owe, the rest stays on your account and is taken from later payouts. We do not debit your bank account.",
      "If cash is not settled, we may stop offering you cash orders, hold payouts, suspend or deactivate your account, and take any step the law allows to recover the money.",
    ),

    h2("8. Fees, payouts and tax"),
    ul(
      "You are paid a fee for each delivery you complete. The fee schedule is shown in the app. It can change, and we will notify you in the app before a change takes effect.",
      "Incentives and adjustments, if there are any, are shown in the app.",
      "We pay out weekly, to the bank account or UPI ID you gave us, on the payout day shown in the app. The app shows your earnings, the deductions taken and your payout history.",
      "If you change your bank or UPI details, we may hold payouts until the new details have been checked.",
      "A payout can be reduced by cash you owe (section 7) and by tax we are required by law to deduct at source, where that applies. You are responsible for any other tax on your earnings.",
    ),

    h2("9. Riding safely"),
    ul(
      "Follow all traffic laws. Do not ride under the influence of alcohol or drugs, and do not handle your phone while your vehicle is moving.",
      "If a delivery is not safe to complete, do not complete it. Tell Homekrafted support in the app.",
      "In an emergency, call the emergency services first (112 in India). The SOS button in the app records your last known location and alerts the Homekrafted team. It does not replace calling the emergency services.",
      "Unless we tell you otherwise in the app, this agreement does not include accident, medical or vehicle insurance for you. You are responsible for the insurance the law requires for your vehicle. If we later arrange cover for riders, we will tell you in the app what it covers and how to make a claim.",
    ),

    h2("10. Conduct"),
    p("You must:"),
    ul(
      "treat buyers, kitchens, other riders and Homekrafted staff with respect;",
      "not harass, threaten or discriminate against anyone;",
      "keep your account to yourself: do not let anyone else ride on it and do not share your sign-in;",
      "not fake your location, your photos, a delivery code or your documents;",
      "not mark a delivery as complete unless it has been delivered;",
      "not ask a buyer for money that the app has not told you to collect.",
    ),

    h2("11. Pausing or ending your account"),
    ul(
      "You can stop riding at any time by going offline, and you can ask us to close your account (section 12).",
      "We may pause, suspend or deactivate an account for reasons such as: false or expired documents; cash that has not been settled; fraud, theft or tampering with an order; misuse of a buyer’s details; serious or repeated complaints; putting anyone at risk; or breaking this agreement or the law.",
      "Where we do, we will tell you the reason, unless the law or a safety concern stops us from doing so.",
      "You can ask us to review a decision by writing to {{supportEmail}} or raising a support ticket in the app. We will review it and reply in writing.",
      "Ending your account does not cancel what either of us owes. We still pay you for deliveries you completed, less what you owe us, and you still settle any cash you hold.",
    ),

    h2("12. Closing your account and your data"),
    ul(
      "You can ask us to close your account from the app. We will not act on the request while you hold cash that is not settled, have a delivery in progress, or have a payout or a cash deposit still being processed. The app tells you which of these applies.",
      "Closing your account does not delete your data by itself. A member of the Homekrafted team handles the request. Some records have to be kept for as long as the law requires, and the Privacy Policy explains what we keep and why.",
    ),

    h2("13. Registration of gig and platform workers"),
    p(
      "Indian social-security law (the Code on Social Security, 2020, and the rules made under it) asks platforms like Homekrafted to register gig and platform workers on a government portal and to report when they join and when they leave. By accepting this agreement, you agree that we may share the details the portal asks for, which can include your name, date of birth, gender, phone number, the last 4 digits of your Aadhaar number, your vehicle and your area. The Privacy Policy explains this further.",
    ),

    h2("14. Complaints and grievances"),
    p(
      "If you have a complaint about your account, a payout, a deactivation or how your data is handled, write to {{grievanceEmail}}. The Grievance Redressal Policy on the Homekrafted website explains how we acknowledge and handle complaints. Our grievance officer is:",
    ),
    officer(),

    h2("15. Limits on our responsibility"),
    p(
      "To the extent the law allows, Homekrafted is not liable for indirect or consequential loss, or for loss, damage or injury that comes from how you ride or from things outside our reasonable control. Nothing in this agreement limits a liability that the law does not allow us to limit, and nothing in it takes away a right you have under law that cannot be given up by agreement.",
    ),

    h2("16. Governing law"),
    p(
      "This agreement is governed by the laws of India. The courts at Chandigarh have jurisdiction over any dispute about it.",
    ),

    h2("17. Changes to this agreement"),
    p(
      "We may change this agreement. Each version has a version number and an effective date at the top of this page. We will notify you of material changes, for example in the app or by message, before they take effect. If you keep taking deliveries after a change takes effect, you accept the new version. If you do not agree with it, stop riding and ask us to close your account.",
    ),

    h2("18. Contact"),
    lines("Questions about this agreement: {{supportEmail}}"),
  ],
};
