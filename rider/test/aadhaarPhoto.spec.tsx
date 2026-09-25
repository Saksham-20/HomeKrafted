/**
 * Aadhaar: what the app keeps, and what it tells the rider to do about the
 * photograph (docs/RIDER-APP.md D12; the rider privacy notice).
 *
 * The app is allowed the last 4 digits of the NUMBER a rider types. Nothing
 * on the server masks an IMAGE, and both sides of the card print all twelve
 * digits — so the rider's own hand does it, and the instruction has to come
 * BEFORE the camera control, on both Aadhaar tiles, in every language the
 * onboarding ships in. The sentences below are written out by hand.
 */
import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ReactTestInstance, ReactTestRenderer } from "react-test-renderer";

import { getMe } from "@/api/rider";
import type { Language } from "@/i18n";
import { translate } from "@/i18n";
import { STRINGS } from "@/i18n/strings";
import AccountDocumentsScreen from "../app/(app)/account/documents";
import DocumentsStep from "../app/(onboarding)/documents";
import IdentityStep from "../app/(onboarding)/identity";
import { makeRiderMe } from "./fixtures";
import { allText, renderScreen, requireControl, textContent } from "./render";

jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock("@/api/rider", () => ({ getMe: jest.fn(), updateApplication: jest.fn() }));

const getMeMock = getMe as jest.Mock;

const COVER: Record<Language, string> = {
  en: "Cover the first 8 digits of your Aadhaar number before you take the photo.",
  hi: "फ़ोटो लेने से पहले अपने आधार नंबर के पहले 8 अंक ढक लें।",
  pa: "ਫੋਟੋ ਖਿੱਚਣ ਤੋਂ ਪਹਿਲਾਂ ਆਪਣੇ ਆਧਾਰ ਨੰਬਰ ਦੇ ਪਹਿਲੇ 8 ਅੰਕ ਢੱਕ ਲਓ।",
};

// The tile labels, per language, exactly as `documents.kind.*` ships them.
const LABEL: Record<Language, { front: string; back: string; selfie: string; pan: string; bank: string }> = {
  en: { front: "Aadhaar (front)", back: "Aadhaar (back)", selfie: "A selfie", pan: "PAN card", bank: "Cancelled cheque or passbook photo" },
  hi: { front: "आधार (आगे का हिस्सा)", back: "आधार (पीछे का हिस्सा)", selfie: "एक सेल्फ़ी", pan: "पैन कार्ड", bank: "कैंसल चेक या पासबुक की फ़ोटो" },
  pa: { front: "ਆਧਾਰ (ਅਗਲਾ ਪਾਸਾ)", back: "ਆਧਾਰ (ਪਿਛਲਾ ਪਾਸਾ)", selfie: "ਇੱਕ ਸੈਲਫੀ", pan: "ਪੈਨ ਕਾਰਡ", bank: "ਕੈਂਸਲ ਚੈੱਕ ਜਾਂ ਪਾਸਬੁੱਕ ਦੀ ਫੋਟੋ" },
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  getMeMock.mockResolvedValue(makeRiderMe({ status: "applied", vehicleType: "bicycle" }));
});

async function inLanguage(language: Language): Promise<void> {
  await AsyncStorage.setItem("hkr_language_v1", language);
}

/** Every node inside `wrap`, in the order the screen reads them (depth-first, parents before children). */
function inReadingOrder(wrap: ReactTestInstance): ReactTestInstance[] {
  return wrap.findAll(() => true);
}

/**
 * The one tile whose camera control carries `label`: is the cover sentence in
 * that tile's own wrapper, and does it come before the control?
 */
function coverBeforeControl(tree: ReactTestRenderer, label: string, sentence: string): "before" | "after" | "absent" {
  const control = requireControl(tree, label);
  const wrap = control.parent;
  if (!wrap) throw new Error(`The control ${label} has no tile around it`);
  const nodes = inReadingOrder(wrap);
  const cover = nodes.find((node) => textContent(node) === sentence);
  if (!cover) return "absent";
  return nodes.indexOf(cover) < nodes.indexOf(control) ? "before" : "after";
}

describe("the documents step (onboarding)", () => {
  test.each<Language>(["en", "hi", "pa"])(
    "%s: both Aadhaar tiles say to cover the first 8 digits BEFORE their photo control — and the other tiles say nothing of the kind",
    async (language) => {
      await inLanguage(language);
      const { tree } = await renderScreen(React.createElement(DocumentsStep));

      expect(coverBeforeControl(tree, LABEL[language].front, COVER[language])).toBe("before");
      expect(coverBeforeControl(tree, LABEL[language].back, COVER[language])).toBe("before");
      expect(coverBeforeControl(tree, LABEL[language].selfie, COVER[language])).toBe("absent");
      expect(coverBeforeControl(tree, LABEL[language].pan, COVER[language])).toBe("absent");
      expect(coverBeforeControl(tree, LABEL[language].bank, COVER[language])).toBe("absent");
    },
  );

  test("the sentence is on screen exactly twice (front, back) — once per photo the rider is about to take", async () => {
    const { tree } = await renderScreen(React.createElement(DocumentsStep));

    expect(allText(tree).split(COVER.en)).toHaveLength(3);
  });
});

describe("the Account re-upload screen (the same tile)", () => {
  test("says it there too: a retake of an Aadhaar photo is the same photograph of the same number", async () => {
    getMeMock.mockResolvedValue(makeRiderMe({ status: "approved", vehicleType: "bicycle" }));
    const { tree } = await renderScreen(React.createElement(AccountDocumentsScreen));

    expect(coverBeforeControl(tree, LABEL.en.front, COVER.en)).toBe("before");
    expect(coverBeforeControl(tree, LABEL.en.back, COVER.en)).toBe("before");
    expect(coverBeforeControl(tree, LABEL.en.pan, COVER.en)).toBe("absent");
  });
});

describe("the identity step's own helper line", () => {
  test("is true: only the last 4 digits of the number typed are kept, and the photo must not show the first 8", async () => {
    const { tree } = await renderScreen(React.createElement(IdentityStep));

    const helper =
      "Type only the last 4 digits — that's all we keep of the number you type. The photos of your Aadhaar card must not show the first 8 digits, so cover them before you take each photo.";
    expect(translate("identity.aadhaarHelper", "en")).toBe(helper);
    expect(allText(tree)).toContain(helper);
    // The old line promised "never the full number" — untrue of a photograph nothing masks.
    expect(allText(tree)).not.toContain("only ever store");
    expect(allText(tree)).not.toContain("never the full number");
  });

  test.each<Language>(["hi", "pa"])("%s: the helper names both numbers, 4 (kept) and 8 (to cover), like the English", (language) => {
    const helper = translate("identity.aadhaarHelper", language);

    expect(helper).toContain("4");
    expect(helper).toContain("8");
    expect(helper).not.toBe(translate("identity.aadhaarHelper", "en"));
  });
});

describe("string parity", () => {
  test.each<Language>(["en", "hi", "pa"])("the cover sentence is written out in %s", (language) => {
    expect(translate("identity.aadhaarPhotoCover", language)).toBe(COVER[language]);
  });

  test("both the new and the reworded identity key carry all three languages (test/i18n.spec.ts holds every `identity.` key to Punjabi)", () => {
    for (const key of ["identity.aadhaarHelper", "identity.aadhaarPhotoCover"] as const) {
      const entry = STRINGS[key] as { en: string; hi?: string; pa?: string };
      expect(entry.en).not.toBe("");
      expect(entry.hi).toBeTruthy();
      expect(entry.pa).toBeTruthy();
    }
  });
});
