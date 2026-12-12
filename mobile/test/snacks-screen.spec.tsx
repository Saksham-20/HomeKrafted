/**
 * The channel rules, where they actually bite.
 *
 * Snacks is the module whose whole shape is a channel decision: browsable
 * on every surface, and no cart on any of them, because the WhatsApp
 * message **is** the order. The failure mode is not a crash — it is a
 * screen that grows a cart because a cart is what a menu usually has.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Linking, Text as RNText } from "react-native";

import { getChannelRule, isChannelEnabled } from "@shared/channel";
import type { Snack } from "@shared/types";

// Above the `jest.mock` calls: babel hoists them over the imports.
import SnacksScreen from "../app/snacks";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

const mockState = { snacks: [] as Snack[] };

jest.mock("@/query/catalogue", () => ({
  coordsKey: () => null,
  useSnacks: () => ({ data: mockState.snacks, isPending: false, error: null, refetch: jest.fn() }),
}));

jest.mock("@/location/LocationContext", () => ({
  useLocation: () => ({
    ready: true,
    coords: undefined,
    area: undefined,
    source: "none",
    asked: false,
    locating: false,
    error: undefined,
    requestDeviceLocation: jest.fn(async () => false),
    setArea: jest.fn(),
    dismiss: jest.fn(),
    clear: jest.fn(),
    areas: [],
    areaGroups: [],
  }),
  LocationProvider: ({ children }: { children: React.ReactNode }) => children,
}));


function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((n) => n.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join("|");
}

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<SnacksScreen />);
  });
  return tree;
}

const mathri = {
  id: "sn1",
  slug: "masala-mathri",
  name: "Masala Mathri",
  description: "",
  price: 120,
  category: "savoury",
  diet: "veg",
  imagePlaceholder: "",
  available: true,
} as unknown as Snack;

const source = readFileSync(path.resolve(__dirname, "../app/snacks.tsx"), "utf8")
  // Comments stripped: this screen's doc comment names every flag it must
  // not reach into, and a scan counting prose as code fails on the
  // paragraph explaining the rule.
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:])\/\/.*$/gm, "$1");

beforeEach(() => {
  mockState.snacks = [];
  jest.spyOn(Linking, "openURL").mockResolvedValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
});

test("the channel rule says no cart and no checkout, and the screen builds neither", () => {
  const rule = getChannelRule("snacks");
  expect(rule.hasMenuOnWeb).toBe(true);
  expect(rule.hasCartOnWeb).toBe(false);
  expect(rule.hasCheckoutOnWeb).toBe(false);
  // No add-to-cart, no checkout route, no cart context. The failure mode
  // here is a screen that grows a cart because a menu usually has one.
  expect(source).not.toMatch(/addItem|useCart|\/checkout|\/cart/);
});

test("flags are read through the accessors, never off CHANNEL_RULES", () => {
  // `enabled` is the odd flag out — every other one describes how a LIVE
  // module behaves, so reaching into the object answers the wrong
  // question truthfully. `SnacksClient` gated its pre-order picker on
  // `CHANNEL_RULES.snacks.hasPreOrderOnWeb`; it reads the accessor now.
  expect(source).toMatch(/isChannelEnabled\(/);
  expect(source).toMatch(/getChannelRule\(/);
  expect(source).not.toMatch(/CHANNEL_RULES\s*[.[]/);
});

test("pre-order is offered even though checkout is impossible", () => {
  // Scheduling is information, not a transaction — which is the whole
  // reason `hasPreOrderOnWeb` is a separate flag.
  expect(getChannelRule("snacks").hasPreOrderOnWeb).toBe(true);
  expect(isChannelEnabled("snacks")).toBe(true);
});

test("the slot rides in the message, never into a record", () => {
  // `buildSnackListMessage` takes the slot and puts it in the text. If
  // pre-order ever wrote an order row, it would have reopened the cart
  // question the channel table exists to close.
  expect(source).toMatch(/buildSnackListMessage\(/);
  expect(source).toMatch(/describeSlot\(/);
});

test("the menu renders and an unavailable snack is marked, not hidden", () => {
  mockState.snacks = [mathri, { ...mathri, id: "sn2", name: "Besan Ladoo", available: false }];
  const out = textOf(render());
  expect(out).toContain("Masala Mathri");
  expect(out).toContain("Besan Ladoo");
  expect(out).toContain("Off the menu today");
});

test("an empty menu names the next action", () => {
  const out = textOf(render());
  expect(out).toContain("No snacks near you yet");
  expect(out).toContain("Change area");
});

test("nothing claims rider tracking or app-only meals", () => {
  // The web's snacks aside says "Full meals & live rider tracking are on
  // the Homekrafted app". Neither is true of what ships: there is no
  // same-day module on the server, and no rider GPS exists on either half
  // of the platform — a courier carries gifts and never food. A9 corrects
  // that copy; this screen does not repeat it.
  expect(source).not.toMatch(/live rider|rider tracking|track.*map/i);
  expect(source).not.toMatch(/full meals/i);
});

test("the WhatsApp failure names the right party", () => {
  // We could not hand off. That is not a statement about their network —
  // `docs/ERROR-HANDLING.md`'s rule, and the one the uploads copy breaks.
  expect(source).not.toMatch(/check your (internet )?connection/i);
});
