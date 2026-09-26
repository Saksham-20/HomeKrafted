/**
 * Draft — requires legal review before public launch.
 *
 * (This banner is source-only. It is deliberately not rendered to riders.)
 *
 * The Rider Privacy Policy. Drafted from `docs/RIDER-APP.md` §7 and from what
 * the server and the app actually collect and do. The rules in
 * `agreement.ts` apply here unchanged (no figure that is a setting, no claim
 * the product does not back, tokens for the company's details, bump
 * `versions.ts` when the wording changes) — with one that matters more in
 * this file:
 *
 * - **What it says we collect and keep must stay true, so it prints a
 *   retention period only where a job deletes on that schedule.** The plan
 *   (§7) fixes 30 days for location points and 180 for delivery proofs. The
 *   30 is printed: `RiderLocationRetentionService`
 *   (`server/src/rider/location-retention.service.ts`) has its own timer,
 *   reads no dispatch flag and deletes every `RiderLocationPing` older than
 *   `PING_RETENTION_DAYS`, pinned by `location-retention.spec.ts` and an
 *   e2e; `rider-legal.spec.ts` reads that constant, so the policy and the
 *   job cannot drift apart unnoticed. The 180 is not printed, because
 *   nothing deletes a `DeliveryProof` row or its file — those, and
 *   everything else, are kept "for as long as we need them", a standard a
 *   person can honour. To print 180, land the proof purge first (with an e2e
 *   that proves it deletes), then extend that test to name it.
 * - **Nothing masks an Aadhaar photograph, so the text asks and says so.**
 *   D12 has the rider upload a card with the first 8 digits covered, but the
 *   app only asks for the photo and the server only re-encodes it (no
 *   redaction). The policy therefore *asks* the rider to cover the digits,
 *   says we do not do it for them, and says a photo showing more may be sent
 *   back — an admin is told the same on the document row. Writing "with the
 *   number masked" as a fact was untrue for any rider who photographed the
 *   whole card. Whether the images should be collected at all is counsel's
 *   call, not this file's.
 * - **Erasure is a person's work, and the text says so.** Nothing in the
 *   product erases a rider's rows (`RiderDeletionService` records the
 *   request; `AdminRidersService.deactivate` deletes nothing), and §7 says
 *   the request is handled by a member of the team, as the agreement's
 *   section 12 does.
 * - **Section 7 says what the downloadable copy holds and what it does not, and
 *   that is the export's own field list.** `GET /rider/me/export`
 *   (`server/src/rider/rider-export.mapper.ts`) carries the profile, consents,
 *   document statuses, deliveries (area labels only), when each proof photo
 *   was taken, cash entries, deposits, payouts, SOS alerts with the position
 *   each carried, tickets, the phones registered for notifications (platform,
 *   app version, when registered and last seen — never the token), the last
 *   position the app saw and a *summary* of the location trail; it leaves out
 *   the trail itself, the KYC photographs, the proof photographs, the
 *   notification tokens and everybody else's details, and says so inside the
 *   file (`notIncluded`). The policy must not promise more than that or hide
 *   part of it, so `rider-legal.spec.ts` reads the mapper and fails the build
 *   when a section is added or an exclusion changes without this text changing
 *   with it. The trail and the KYC photographs are described as available on
 *   request through support because the export itself tells the rider to ask
 *   support for them.
 * - **No position is recorded with a delivery photo, so none is claimed.** The
 *   draft once said the location was "recorded with" a proof photo and that the
 *   copy shows "when and where" each was taken. `RiderJobsService#pickupPhoto`,
 *   `#dropPhoto` and `#failedPhoto` create the `DeliveryProof` row with no
 *   lat/lng (the columns exist and stay empty), and the delivery record keeps
 *   the *time* the rider arrived (`arrivedPickupAt`, `arrivedDropAt`), not a
 *   place. The words are "when", never "where".
 * - **Section 2 says what location is used for, and that is what the code does
 *   with it, nothing more.** Dispatch ranks eligible online riders by distance
 *   from the pickup and by delivery area (`dispatch.ts`, `DispatchService`);
 *   `arrivedPickup`/`arrivedDrop` compare the position sent at the Arrived tap
 *   with the address; an SOS is stored with the position the app sent, else the
 *   newest ping under fifteen minutes old (`sos.ts#coordsForNewSos`); and an
 *   admin holding `riders` can read the pings of one delivery
 *   (`AdminDeliveriesService`, newest 200). Buyers see a first name, a status
 *   and the delivery code (`mapDeliveryForBuyer`); kitchens a first name, a
 *   status and a vehicle type (`mapDeliveryForSeller`) — no position. "To show
 *   buyers the status of their order" was listed as a use of location and
 *   nothing derives an order's status from it, so it is gone. Do not add a use
 *   the code does not make (an ETA is the standing example — none exists).
 * - **The notification token is described because R6a stores one, and only as
 *   far as the code goes.** `RiderDevice` (`server/src/rider/rider-device.*`)
 *   holds one row per phone: the token, the platform, the app version and when
 *   it was last seen. It is registered only with the notification permission
 *   granted (`rider/src/push/register.ts`), sent only delivery-offer,
 *   assignment and cancellation pushes (`rider-push.ts` — a job number, an
 *   offer or job id and a time, never an address, a name, a phone number, an
 *   amount or the delivery code; a structural spec scans it), returned by no
 *   route, left out of the export, and removed on sign-out (best effort,
 *   `signOut.ts`), when an admin deactivates the rider (`AdminRidersService`),
 *   or when FCM answers that it is dead (`RiderPushService`). A *deletion
 *   request* alone keeps it, on purpose (cancelling the request must not
 *   silently stop the notifications), which is why §6 says "until your
 *   engagement with us ends" and not "when you ask us to delete". Firebase's
 *   own installation identifier and app-version collection are Google's, read
 *   off Google's Firebase data-disclosure page (`docs/RIDER-PLAY-LISTING.md`
 *   §3); the sentence about them is conditional on the build shipping
 *   `google-services.json`, as the feature is.
 * - **Withdrawing a consent is a request to support, and the text says the app
 *   has no button for it.** What stops location collection at once is going
 *   offline (`stopBackgroundLocation`; the server drops pings from a rider who
 *   is not online), except mid-delivery, when the server refuses to let a rider
 *   go offline.
 * - **The encryption-at-rest sentence stays unsaid.** Nothing here can verify
 *   the database or the disk is encrypted, so §9 says "encrypted connections"
 *   (the production build's transport) and nothing about storage.
 * - **The account-deletion page is `/rider/delete-account`
 *   (`delete-account.ts`), and §7 links to it** through `{{deleteAccountLink}}`.
 * - **"We do not collect" is a statement about the app's manifest.**
 *   `rider/app.json` blocks audio recording and gallery access and asks for
 *   no contacts, SMS or call-log permission; that is what the sentence
 *   rests on. Adding one of those permissions makes the sentence false.
 */
import { h2, officer, p, ul } from "./types";
import type { RiderLegalDoc } from "./types";
import { RIDER_LEGAL_EFFECTIVE_DATE, RIDER_PRIVACY_VERSION } from "./versions";

export const RIDER_PRIVACY: RiderLegalDoc = {
  slug: "privacy",
  path: "/rider/privacy",
  title: "Rider Privacy Policy",
  description:
    "What personal data Homekrafted collects from delivery riders, why, who sees it, how long we keep it, and your rights.",
  lead: "This policy explains what personal information Homekrafted collects from delivery riders, why we collect it, who sees it, how long we keep it and the choices you have. It applies to the Homekrafted Rider app and to how we handle your rider account.",
  version: RIDER_PRIVACY_VERSION,
  effectiveDate: RIDER_LEGAL_EFFECTIVE_DATE,
  blocks: [
    h2("1. Who is responsible for your data"),
    p(
      "{{legalName}}, which operates Homekrafted, decides why and how your personal data is used, and is responsible for it under the Digital Personal Data Protection Act, 2023 (the “DPDP Act”). In this policy, “we” means Homekrafted.",
    ),

    h2("2. What we collect"),
    p("What you give us:"),
    ul(
      "your name, date of birth, gender (optional), phone number, email address (optional), home address and pincode, and the languages you speak;",
      "an emergency contact: their name, how they are related to you and their phone number;",
      "your vehicle type and registration number, and your driving licence number and its expiry date;",
      "your PAN, and your bank account or UPI details for payouts;",
      "your T-shirt size, for your rider kit.",
    ),
    p(
      "Photos of yourself and your documents, taken with the app’s camera: a selfie, the front and back of your Aadhaar, your PAN, your driving licence, your vehicle’s registration and insurance, a photo of your vehicle with its number plate, and your cancelled cheque or passbook. Which of these we ask for depends on the vehicle you ride. Please cover the first 8 digits of your Aadhaar number before you photograph the card. Of your Aadhaar number, we keep only the last 4 digits as data. We do not mask the photograph for you, so a photo that shows more of the number is stored as it shows it, and our team may ask you to take it again.",
    ),
    p("What the app collects while you ride:"),
    ul(
      "Your precise location, only while you are online or on a delivery. The app shows a notification while it is using your location, and it stops when you go offline. We use it to decide which deliveries to offer you, based on how near you are to the pickup and which delivery area you are in; to check that you are at the kitchen or at the drop-off address when you tap Arrived; to attach your position to an SOS alert; and so that a member of our team can see the route of a delivery if something goes wrong. Buyers and kitchens do not see your location.",
      "Delivery records: the orders you were offered, accepted, declined or completed, with times, including when you arrived at the kitchen and at the drop-off address, and the photos you took at pickup and drop-off.",
      "Whether the delivery code was entered correctly, and how many attempts it took.",
      "Cash and money records: cash you collected, deposits you made, deductions, payouts and adjustments.",
      "Support and safety records: help tickets you raise, and any SOS alert you send, with your position: the one the app sends with the alert or, if it has none, your most recent position if that is recent.",
      "Basic technical information that comes with every request from your phone to our servers, such as your IP address, the app version and the type of phone.",
      "Your consents: which version of the agreement and of this policy you accepted, and when, and when you gave your location and verification consents.",
      "If you allow notifications, a notification token for each phone you use the app on, with the app version and when the phone was last seen. The token is a code that lets us send that phone a notification, and we use it only to send you delivery offers, and alerts when a delivery is assigned to you or cancelled. Google’s Firebase Cloud Messaging delivers these notifications, so Google handles the token and each notification on its way to your phone. A notification never shows a pickup or drop-off address, anyone’s name, a phone number or an amount: only the delivery’s reference number, or how long an offer is open. The token is not shown to anyone.",
    ),
    p(
      "What we do not collect: your call logs, your contacts, your text messages, audio recordings or your photo gallery. Photos come only from the camera, taken inside the app.",
    ),

    h2("3. Why we use your data"),
    ul(
      "to check who you are and whether you can ride, and to keep checking that your documents are valid;",
      "to offer you deliveries, match them to nearby riders and let you complete them;",
      "to send you notifications about delivery offers, and about deliveries assigned to you or cancelled;",
      "to show kitchens and buyers who is handling an order and how it is going;",
      "to pay you, and to record and settle the cash you collect;",
      "to keep riders, buyers and kitchens safe, to handle SOS alerts and support requests, and to look into fraud and misuse;",
      "to meet legal duties, including registering gig and platform workers with the government;",
      "to keep the service working, secure and fair.",
    ),
    p("We do not use your data for anything unrelated to these purposes without asking you first."),

    h2("4. The basis on which we use it"),
    p(
      "We use your data with your consent, which you give in the app before you start. Your location and the verification of your identity and documents each have their own consent, separate from the agreement and from this policy. We may also use data without consent where the DPDP Act allows it, for example to meet a legal obligation, or to respond to a medical emergency or a threat to someone’s life or safety.",
    ),
    p(
      "You can withdraw a consent at any time. The app has no button for it: ask through support in the app, or write to {{supportEmail}}. Going offline in the app stops your location being collected straight away, unless you are in the middle of a delivery. If you withdraw a consent we need in order to run the service, for example your location while you are online, we may not be able to offer you deliveries. Withdrawing a consent does not undo what we did while it was in place.",
    ),

    h2("5. Who sees your data"),
    ul(
      "Buyers see your first name and the status of their order.",
      "Kitchens see your first name when you come to collect an order.",
      "Homekrafted staff who need it for their work, such as rider verification, support and payouts, can see your details and documents. Your documents are stored privately, and every time a staff member opens one, that is recorded.",
      "Homekrafted staff who dispatch orders and handle safety alerts can see your location: the route of a delivery, and the position that comes with an SOS alert. Buyers and kitchens cannot see it.",
      "The government’s registration portal for gig and platform workers receives the details it requires when you join and when you leave.",
      "Payment providers and banks receive what they need to pay you. If we arrange insurance for riders, the insurer receives what it needs to do so.",
      "Companies that help us run the service, such as hosting, messaging and SMS providers, who may use your data only to do that job for us.",
      "Google, whose Firebase Cloud Messaging service delivers our notifications to your phone. To do that it handles your notification token and the notifications themselves. Firebase also creates its own identifier for the app on your phone and collects the app version and technical details about the phone, which Google describes on its Firebase pages.",
      "Courts, regulators and the police, when the law requires us to share it.",
    ),
    p("We do not sell your personal data."),

    h2("6. How long we keep it"),
    ul(
      "The trail of location points the app records while you are online or on a delivery: for 30 days, and then it is deleted automatically.",
      "Delivery proof photos: for as long as we need them to run deliveries, to keep riders and buyers safe, and to look into a complaint or a dispute.",
      "The notification token for each of your phones: until you sign out of the app on that phone, until your engagement with us ends, or until Google tells us the token no longer works. If your phone cannot reach us when you sign out, the token stays until one of the other two happens.",
      "Identity and verification documents and your account details: for as long as you ride with us, and afterwards for the period the law requires us to keep them.",
      "Everything else, such as delivery, cash, payout and support records, and the location an SOS alert carried: for as long as we need it for the purposes in this policy and as the law requires.",
    ),
    p(
      "When we no longer need data for these purposes, and the law does not require us to keep it, we delete it or remove what links it to you.",
    ),

    h2("7. Your rights"),
    p("Under the DPDP Act you have the right to:"),
    ul(
      "know what personal data we hold about you and how it is used. You can download a copy of your data in the app, which the next two paragraphs describe, or ask us for it;",
      "have data that is wrong or out of date corrected. You can change many details in the app, or ask us;",
      "ask us to erase your data. You can ask us to close your account in the app, or without the app on our “{{deleteAccountLink}}” page, and a member of our team handles the request. We will erase what we are not required to keep, once any cash, delivery, payout or deposit that is still open has been settled;",
      "withdraw a consent you gave;",
      "nominate another person to exercise these rights for you if you die or are unable to act for yourself;",
      "have your grievance heard, as the next section explains.",
    ),
    p(
      "The copy you can download in the app holds your profile, your consents, the status of each document you uploaded, your deliveries (with the areas only, never a buyer’s or a kitchen’s address), when each pickup and drop-off photo was taken, your cash entries, deposits and payouts, your SOS alerts with the position the app had when you sent each one, your support tickets, the phones registered for notifications (with the app version each runs and when each was last seen), the last position the app saw, and a summary of your location trail: how many points we hold, and from when to when.",
    ),
    p(
      "The copy does not hold the location trail itself, or the photographs of yourself and your documents that you uploaded for verification. Both are available on request: ask through support in the app, or write to {{supportEmail}}. It also leaves out the photos you took at pickup and drop-off, and the names, contact details and addresses of the buyers and kitchens you delivered for, because that is their information as well as yours. The notification tokens for your phones are left out too, because a token works like a password for sending to that phone.",
    ),
    p(
      "Some records cannot be erased on request because the law requires us to keep them. We will tell you which ones, and why. To use any of these rights, use support in the app or write to {{supportEmail}}.",
    ),

    h2("8. Grievance officer"),
    p(
      "If you are not happy with how we have used your data, write to {{grievanceEmail}}. Our grievance officer is:",
    ),
    officer(),
    p(
      "If you are still not satisfied after our reply, you may complain to the Data Protection Board of India, as the DPDP Act provides.",
    ),

    h2("9. How we protect your data"),
    ul(
      "Photos of your identity documents are stored in private storage that is not served on the public internet, and only authorised Homekrafted staff can open them.",
      "Photos you take in the app have their embedded location and camera details removed before we store them. Your location is sent separately, and only while you are online.",
      "Data travels between your phone and our servers over encrypted connections.",
      "No system is completely secure. If a breach affects your personal data, we will tell you and the authorities as the law requires.",
      "If you think somebody else has used your account, tell us straight away.",
    ),

    h2("10. Children"),
    p(
      "Homekrafted Rider is for people who are 18 or older. We check your date of birth when you sign up, and we do not knowingly collect data from anyone under 18.",
    ),

    h2("11. Changes to this policy"),
    p(
      "We may update this policy. Each version has a version number and an effective date at the top of this page. We will notify you of material changes, for example in the app or by message, before they take effect.",
    ),

    h2("12. Contact"),
    p("For any question about this policy, write to {{supportEmail}}."),
  ],
};
