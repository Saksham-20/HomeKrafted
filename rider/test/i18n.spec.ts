/**
 * `translate()` — a key with no `hi`/`pa` entry falls back to `en`, never
 * a blank string, and every key an R5a screen actually uses ships
 * complete in all three languages (docs/RIDER-APP.md R5a's floor: "pa for
 * onboarding + job flow at minimum," and onboarding is the whole of this
 * milestone).
 */
import { translate } from "@/i18n";
import { STRINGS, type StringKey } from "@/i18n/strings";

test("returns the language's own string when present", () => {
  expect(translate("common.continue", "hi")).toBe("जारी रखें");
  expect(translate("common.continue", "pa")).toBe("ਜਾਰੀ ਰੱਖੋ");
  expect(translate("common.continue", "en")).toBe("Continue");
});

test("falls back to English for a key missing in the requested language, never a blank string", () => {
  // A synthetic gap, not a real one — proves the fallback mechanism
  // itself rather than today's coverage (the next test covers that).
  // Cast away the `as const` readonly-ness rather than fighting
  // `@ts-expect-error`'s one-diagnostic-per-union-member placement over
  // an indexed assignment — it is a mutable plain object at runtime.
  const mutable = STRINGS as Record<string, { en: string; hi?: string; pa?: string }>;
  const key: StringKey = "common.continue";
  const original = mutable[key];
  mutable[key] = { en: original.en };
  try {
    expect(translate(key, "pa")).toBe(original.en);
    expect(translate(key, "pa")).not.toBe("");
  } finally {
    mutable[key] = original;
  }
});

/**
 * Every key ships `hi` (docs/RIDER-APP.md R5c: "add en + hi strings for
 * everything"). `pa` is required only for the onboarding + job-flow
 * prefixes that already carried it as of R5a/R5b — R5c's brief is
 * explicit that new money/account/help keys need only en + hi ("pa where
 * the onboarding already has it"), so `PA_REQUIRED_PREFIXES` is that
 * earlier set, not every prefix in the file.
 */
const PA_REQUIRED_PREFIXES = [
  "common.",
  "language.",
  "login.",
  "consents.",
  "personal.",
  "emergency.",
  "vehicle.",
  "identity.",
  "bank.",
  "documents.kind.",
  "documents.status.",
  "zone.",
  "kit.",
  "review.",
  "status.",
  "tabs.",
  "home.",
  "duty.",
  "disclosure.",
  "permissions.",
  "offers.",
  "job.",
  "sos.",
];

function requiresPa(key: string): boolean {
  return PA_REQUIRED_PREFIXES.some((prefix) => key.startsWith(prefix));
}

test("every key has hi — onboarding, job flow and R5c money/account/help all ship in Hindi", () => {
  const missingHi = Object.entries(STRINGS)
    .filter(([, entry]) => !entry.hi)
    .map(([key]) => key);
  expect(missingHi).toEqual([]);
});

test("every onboarding/job-flow key also has pa — R5c's new keys are not held to that floor", () => {
  const entries = STRINGS as Record<string, { en: string; hi?: string; pa?: string }>;
  const missingPa = Object.entries(entries)
    .filter(([key, entry]) => requiresPa(key) && !entry.pa)
    .map(([key]) => key);
  expect(missingPa).toEqual([]);
});
