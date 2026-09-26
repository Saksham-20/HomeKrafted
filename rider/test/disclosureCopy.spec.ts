/**
 * What the app tells a rider about their location, their application and their data — pinned to what
 * the product does, so a claim that is not true cannot come back by editing a string.
 *
 * Found by the Play Store review in docs/RIDER-PLAY-LISTING.md (§4.3, §10):
 *  - the disclosure said "buyers can see your ETA". No buyer surface shows an ETA or a rider's
 *    position (`mapDeliveryForBuyer` returns a status, a first name and the code). The same claim
 *    was in `app.json`'s OS permission strings, which the OS shows to the rider;
 *  - the under-review screen said "This usually takes a couple of days". The recruitment page's rule
 *    (`client/lib/rider-legal/recruitment.ts`) is NO approval-time promise: review is a person reading
 *    documents and nothing commits to a duration.
 *
 * Hindi and Punjabi are UNREVIEWED by a native speaker; what is checked here for them is what a
 * machine can check — the number, the words that carry the promise, and the absence of the removed
 * claims. `test/yourData.spec.tsx` pins the data-export paragraph.
 */
import fs from "fs";
import path from "path";

import { translate, type Language } from "@/i18n";
import { STRINGS } from "@/i18n/strings";

const ROOT = path.resolve(__dirname, "..");
const LANGUAGES: Language[] = ["en", "hi", "pa"];
const DISCLOSURE_KEYS = Object.keys(STRINGS).filter((key) => key.startsWith("disclosure."));
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8")).expo as {
  ios: { infoPlist: Record<string, string> };
  android: { permissions: string[]; blockedPermissions: string[] };
  plugins: unknown[];
};

function textOf(key: string, language: Language): string {
  return translate(key as never, language);
}

describe("the disclosure says only what the product does", () => {
  test("the disclosure has the strings the screen renders: a title, four labelled sections, the offline line and two buttons", () => {
    expect(DISCLOSURE_KEYS.sort()).toEqual(
      [
        "disclosure.title",
        "disclosure.what",
        "disclosure.whatBody",
        "disclosure.when",
        "disclosure.whenBody",
        "disclosure.why",
        "disclosure.whyBody",
        "disclosure.who",
        "disclosure.whoBody",
        "disclosure.stops",
        "disclosure.continue",
        "disclosure.notNow",
      ].sort(),
    );
  });

  test.each(LANGUAGES)("%s: no ETA is promised to anybody, in any disclosure string", (language) => {
    for (const key of DISCLOSURE_KEYS) {
      expect(textOf(key, language)).not.toMatch(/\bETA\b/);
    }
  });

  test("no string in the whole app (English) promises an ETA — the claim is gone, not moved", () => {
    const offenders = Object.entries(STRINGS)
      .filter(([, entry]) => /\bETA\b/.test((entry as { en: string }).en))
      .map(([key]) => key);

    expect(offenders).toEqual([]);
  });

  test("English: the 'background' phrase Google requires, 'location', and the three real uses — dispatch, SOS, a staff view of one delivery", () => {
    const all = DISCLOSURE_KEYS.map((key) => textOf(key, "en")).join(" ");

    expect(all).toMatch(/\blocation\b/i);
    expect(all).toContain("in the background");
    expect(all).toContain("when the app is closed");
    expect(all).toContain("Only while you're online, or on a delivery. Never while you're offline.");
    expect(all).toContain("To offer you deliveries near where you are");
    expect(all).toContain("if you press SOS");
    expect(all).toContain("our team can see the route of one delivery");
    expect(all).toContain("It stops the moment you go offline.");
  });

  test("English: says who sees it, and that buyers and kitchens do not", () => {
    const who = textOf("disclosure.whoBody", "en");

    expect(who).toContain("Homekrafted staff who dispatch orders and handle safety alerts");
    expect(who).toContain("It is not shown to buyers or kitchens.");
  });

  test("English: does not claim the arrival check is background use — it is one foreground read at the Arrived tap", () => {
    expect(DISCLOSURE_KEYS.map((key) => textOf(key, "en")).join(" ")).not.toMatch(/arrival|arrive/i);
  });

  // The one number in the disclosure is the server's, read from the server file, so the two cannot
  // drift (`PING_RETENTION_DAYS`, which the privacy policy also promises).
  test("the retention period is the server's PING_RETENTION_DAYS, in all three languages", () => {
    const server = fs.readFileSync(path.join(ROOT, "..", "server", "src", "rider", "location-retention.service.ts"), "utf8");
    const days = /export const PING_RETENTION_DAYS = (\d+);/.exec(server)?.[1];

    expect(days).toBeDefined();
    expect(textOf("disclosure.whoBody", "en")).toContain(`deleted after ${days} days`);
    expect(textOf("disclosure.whoBody", "hi")).toContain(`${days} दिन`);
    expect(textOf("disclosure.whoBody", "pa")).toContain(`${days} ਦਿਨ`);
  });

  test.each(["hi", "pa"] as const)("%s: is its own language on every disclosure string — not the English fallback — and keeps the words that must not be lost (SOS, Homekrafted)", (language) => {
    for (const key of DISCLOSURE_KEYS) {
      expect(textOf(key, language)).not.toBe(textOf(key, "en"));
    }
    expect(textOf("disclosure.whyBody", language)).toContain("SOS");
    expect(textOf("disclosure.whoBody", language)).toContain("Homekrafted");
  });

  test("every disclosure string has a Punjabi entry (the i18n floor for `disclosure.`)", () => {
    const entries = STRINGS as Record<string, { pa?: string }>;

    expect(DISCLOSURE_KEYS.filter((key) => !entries[key].pa)).toEqual([]);
  });
});

describe("the OS permission strings (app.json) say only true things", () => {
  const plugin = (name: string): Record<string, string> => {
    const found = appJson.plugins.find((entry) => Array.isArray(entry) && entry[0] === name) as [string, Record<string, string>];
    return found[1];
  };
  const osStrings = (): Record<string, string> => ({
    "ios NSLocationWhenInUseUsageDescription": appJson.ios.infoPlist.NSLocationWhenInUseUsageDescription,
    "ios NSLocationAlwaysAndWhenInUseUsageDescription": appJson.ios.infoPlist.NSLocationAlwaysAndWhenInUseUsageDescription,
    "expo-location locationAlwaysAndWhenInUsePermission": plugin("expo-location").locationAlwaysAndWhenInUsePermission,
    "expo-location locationWhenInUsePermission": plugin("expo-location").locationWhenInUsePermission,
  });

  test("all four exist (a missing one would fall back to Expo's generic wording)", () => {
    for (const [name, value] of Object.entries(osStrings())) {
      expect({ name, present: typeof value === "string" && value.length > 20 }).toEqual({ name, present: true });
    }
  });

  test("none of them promises an ETA or mentions buyers seeing anything", () => {
    for (const [name, value] of Object.entries(osStrings())) {
      expect({ name, eta: /\bETA\b/i.test(value), buyers: /buyers?/i.test(value) }).toEqual({ name, eta: false, buyers: false });
    }
  });

  test("the 'always' strings name background use in Google's words and the real uses; both say it stops when the rider goes offline", () => {
    for (const value of [
      osStrings()["ios NSLocationAlwaysAndWhenInUseUsageDescription"],
      osStrings()["expo-location locationAlwaysAndWhenInUsePermission"],
    ]) {
      expect(value).toContain("in the background");
      expect(value).toContain("when the app is closed");
      expect(value).toContain("if you press SOS");
      expect(value).toContain("It stops the moment you go offline.");
    }
  });

  test("the two ios strings and the plugin's two say the same thing (they end up in one Info.plist, and one must not contradict the other)", () => {
    const strings = osStrings();

    expect(strings["ios NSLocationAlwaysAndWhenInUseUsageDescription"]).toBe(strings["expo-location locationAlwaysAndWhenInUsePermission"]);
    expect(strings["ios NSLocationWhenInUseUsageDescription"]).toBe(strings["expo-location locationWhenInUsePermission"]);
  });
});

describe("the under-review screen makes no approval-time promise", () => {
  const DURATION_WORDS: Record<Language, RegExp> = {
    en: /\b(days?|hours?|weeks?|minutes?|usually|typically|normally|soon|shortly|quickly|within|takes?)\b|\d/i,
    hi: /दिन|घंटे|घंटा|हफ़्ते|हफ्ते|सप्ताह|मिनट|आमतौर|जल्द|शीघ्र|\d/,
    pa: /ਦਿਨ|ਘੰਟੇ|ਘੰਟਾ|ਹਫ਼ਤ|ਹਫਤ|ਮਿੰਟ|ਆਮ ਤੌਰ|ਜਲਦੀ|ਛੇਤੀ|\d/,
  };

  test.each(LANGUAGES)("%s: says nothing about how long it takes", (language) => {
    expect(textOf("status.underReviewBody", language)).not.toMatch(DURATION_WORDS[language]);
  });

  // "We'll let you know" went too: the server does message an approved rider, but whether a message
  // reaches a phone depends on provider keys not verified on production — this screen is the one channel
  // the app can vouch for, so it is the one the sentence names.
  test("the removed sentences are gone in every language, and 'we'll let you know' with them", () => {
    expect(textOf("status.underReviewBody", "en")).not.toContain("couple of days");
    expect(textOf("status.underReviewBody", "en")).not.toMatch(/let you know/i);
    expect(textOf("status.underReviewBody", "hi")).not.toContain("कुछ दिन");
    expect(textOf("status.underReviewBody", "hi")).not.toContain("बता देंगे");
    expect(textOf("status.underReviewBody", "pa")).not.toContain("ਕੁਝ ਦਿਨ");
    expect(textOf("status.underReviewBody", "pa")).not.toContain("ਦੱਸਾਂਗੇ");
  });

  test("what it says instead is true: coming back to this screen shows the result", () => {
    // `app/(onboarding)/status.tsx`: approved -> redirected into the app; rejected -> the reason, shown
    // there; still under review -> this text again, with a button that re-reads the application.
    expect(textOf("status.underReviewBody", "en")).toBe(
      "We're checking your details and documents. Come back to this screen to see the result.",
    );
    for (const language of ["hi", "pa"] as const) {
      expect(textOf("status.underReviewBody", language)).not.toBe(textOf("status.underReviewBody", "en"));
    }
  });

  test("no `status.` string in the app (English) states a duration either", () => {
    const offenders = Object.entries(STRINGS)
      .filter(([key]) => key.startsWith("status."))
      .filter(([, entry]) => DURATION_WORDS.en.test((entry as { en: string }).en))
      .map(([key]) => key);

    expect(offenders).toEqual([]);
  });
});
