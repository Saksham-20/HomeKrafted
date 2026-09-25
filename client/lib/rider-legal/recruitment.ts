/**
 * The words on `/rider`, the "Ride with Homekrafted" recruitment page.
 *
 * Held as data (not typed into the component) for the same reason the two
 * legal documents are: `rider-legal.spec.ts` reads it, and a recruitment
 * page is where a business is most tempted to say something it cannot back.
 * The rules, each enforced by that spec:
 *
 * - **No earnings figure, no "guaranteed", no "zero commission"** — pay is
 *   a set of settings an admin edits (`rider.basePay` and friends), and a
 *   number typed here goes stale silently. The page says where to find it.
 * - **No approval-time promise.** Review is a person reading documents; the
 *   page says what happens and never how long it takes.
 * - **No claim about insurance.** Vehicle insurance appears only as a
 *   document the rider must hold, never as something we provide.
 * - **No store URL until there is one.** The Google Play listing does not
 *   exist yet, so the page says so in words. A link to an app that is not
 *   there is worse than no link, and a made-up one is worse than either.
 *
 * `{{supportEmail}}` resolves from `lib/legal.ts`, like the two documents.
 */

export interface RideStep {
  title: string;
  body: string;
}

export interface RideWithUsContent {
  eyebrow: string;
  title: string;
  lede: string;
  /** Shown in the hero where a store button will one day be. Words only. */
  storeStatus: string;
  contactLine: string;
  work: {
    heading: string;
    intro: string;
    ledgerTitle: string;
    steps: readonly string[];
    independent: string;
  };
  who: {
    heading: string;
    intro: string;
    everyoneHeading: string;
    everyone: readonly string[];
    motorHeading: string;
    motor: readonly string[];
  };
  apply: {
    heading: string;
    steps: readonly RideStep[];
  };
  read: {
    heading: string;
    intro: string;
  };
  contact: {
    heading: string;
    body: string;
  };
}

export const RIDE_WITH_US: RideWithUsContent = {
  eyebrow: "Homekrafted Rider",
  title: "Ride with Homekrafted",
  lede: "Deliver food and gifts from home kitchens and makers around the Chandigarh tricity, on your own schedule.",
  storeStatus: "Coming to Google Play soon",
  contactLine: "Questions before you apply? Write to {{supportEmail}}.",

  work: {
    heading: "What the work is",
    intro:
      "You collect a packed order from a home kitchen or a maker and take it to the buyer’s door. Orders are offered to you in the app as they come in, one at a time, and you choose which to take.",
    ledgerTitle: "A delivery, start to finish",
    steps: [
      "An offer arrives in the app, showing the pickup and drop areas, the pay and any cash to collect.",
      "You accept, go to the kitchen and take a photo of the parcel.",
      "You take it to the buyer, who reads out a delivery code.",
      "You type in the code, take a photo at the door, and the delivery is done.",
      "If the buyer paid in cash, you collect it and settle it with Homekrafted.",
    ],
    independent:
      "You ride as an independent partner, not as an employee. You choose when to go online and whether to accept an offer. The fee for each delivery is shown in the app, and the Rider Agreement explains how pay, cash and payouts work.",
  },

  who: {
    heading: "Who can apply",
    intro: "You can apply if you meet these, and you will need the documents to show it.",
    everyoneHeading: "Everyone",
    everyone: [
      "You are 18 or older.",
      "You have your own bicycle, e-bike, scooter or motorcycle.",
      "You have an Android phone with a camera and mobile data. The app is Android-only for now.",
      "You have a bank account or UPI ID for payouts.",
      "You have your PAN and Aadhaar cards to photograph in the app.",
    ],
    motorHeading: "If you ride a scooter or motorcycle",
    motor: [
      "You hold a valid driving licence.",
      "You have the vehicle’s registration certificate and its insurance papers.",
      "You wear a helmet whenever the law says you must.",
    ],
  },

  apply: {
    heading: "How to apply",
    steps: [
      {
        title: "Get the app",
        body: "Download the Homekrafted Rider app. It is coming to Google Play soon.",
      },
      {
        title: "Sign in",
        body: "Sign in with your phone number, then read and accept the Rider Agreement and the Privacy Policy.",
      },
      {
        title: "Add your details",
        body: "Fill in your details and photograph your documents with the app’s camera. There is no gallery upload.",
      },
      {
        title: "We review",
        body: "A person at Homekrafted reviews your documents. If one needs fixing, the app tells you why and which step to redo. Once you are approved, you can go online and start receiving offers.",
      },
    ],
  },

  read: {
    heading: "Read before you apply",
    intro: "These are the two documents you will be asked to accept in the app. Each shows its version and the date it took effect.",
  },

  contact: {
    heading: "Questions",
    body: "Write to {{supportEmail}} and we will get back to you.",
  },
};
