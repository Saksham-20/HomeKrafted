/**
 * The Food tab's two empty states, and the claim it opens on.
 *
 * `/shop` writes **two** empty copies and a port that carries only the
 * obvious one has a blank paragraph in the commonest cold-start case
 * there is: zero results with **no filter active**. That happens on the
 * real catalogue — `buildKitchens` drops a listing whose vendor is
 * missing from the vendor list rather than heading a card "undefined",
 * and `GET /vendors` returns sixty, name-ascending, with no pagination.
 * So a kitchen after roughly 'M' vanishes from its own grid and the
 * screen has nothing to say about it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Product } from "@shared/types";

// Imported above the `jest.mock` calls below on purpose: babel hoists
// every `jest.mock` above the imports, so lexical order here is about
// readability rather than correctness, and `import/first` is right.
import FoodScreen from "../app/(tabs)/food";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const mockState = {
  products: [] as Product[],
  vendors: [] as { id: string; slug: string; name: string }[],
};

jest.mock("@/query/catalogue", () => ({
  coordsKey: () => null,
  useFoodProducts: () => ({ data: mockState.products, isPending: false, error: null, refetch: jest.fn() }),
  useVendors: () => ({ data: mockState.vendors, isPending: false, error: null }),
  useCategories: () => ({ data: [], isPending: false, error: null }),
  useOccasions: () => ({ data: [], isPending: false, error: null }),
}));

// The whole value, not the three fields this screen reads directly:
// `LocationSheet` and `LocationBar` are rendered too, and a partial mock
// fails inside them rather than at the mock, which reads as a bug in the
// component under test.
// The screen renders a product grid, and a grid card offers a "+". Mocked
// at `useAddToCart` rather than at the provider: the seam a screen
// actually consumes is the hook, and mounting a real CartProvider here
// would put a network read behind a rendering test.
jest.mock("@/cart/useAddToCart", () => ({
  useAddToCart: () => ({
    add: jest.fn(),
    soldOut: () => false,
    isAdded: () => false,
    errorFor: () => null,
  }),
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
    .flatMap((node) => node.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join("");
}

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<FoodScreen />);
  });
  return tree;
}

const dish = {
  id: "p1",
  slug: "mango-thokku",
  name: "Mango Thokku",
  vendorId: "vd-missing",
  categoryId: "ct1",
  occasionIds: [],
  dietary: [],
  tags: [],
  images: [],
  rating: 0,
  reviewCount: 0,
  defaultWeightSku: "s1",
  weightOptions: [{ sku: "s1", label: "250 g", price: 200, mrp: 200 }],
  description: "",
} as unknown as Product;

beforeEach(() => {
  mockState.products = [];
  mockState.vendors = [];
});

test("zero results with no filter active gets its own copy, not the filter one", () => {
  // The listing is here; its kitchen is not in the sixty `GET /vendors`
  // returned, so `buildKitchens` drops it and the grid is empty with
  // nothing ticked. "Nothing matches these filters" would be a lie, and
  // "Clear filters" would be a button that does nothing.
  mockState.products = [dish];
  const out = textOf(render());
  expect(out).toContain("No kitchens deliver here yet");
  expect(out).toContain("Change area");
  expect(out).not.toContain("Clear filters");
});

test("an empty catalogue says the same thing — never a blank", () => {
  const out = textOf(render());
  expect(out).toContain("No kitchens deliver here yet");
});

test("the tab opens on kitchens", () => {
  // Ordering cooked food is a decision about who made it. A dish wall
  // here reverses the one rule making the food half honest, and it is
  // the reversal every delivery app invites.
  mockState.products = [dish];
  const tree = render();
  const out = textOf(tree);
  // The view switch is a segmented control since 2026-09-06, so both
  // words are on screen and the assertion is about which is *selected* —
  // the old button was labelled with the view you were not in, which
  // meant the screen never said which one you were.
  expect(out).toContain("Kitchens");
  expect(out).toContain("Dishes");
  const selected = tree.root.find(
    (node) =>
      typeof node.type !== "string" &&
      node.props.accessibilityRole === "tab" &&
      node.props.accessibilityLabel === "Kitchens",
  );
  expect(selected.props.accessibilityState.selected).toBe(true);
});

test("the header never blames the connection when a read fails", () => {
  // `docs/ERROR-HANDLING.md`: name the right party. We cannot tell from
  // a phone whether it was their network or our box — and the reachability
  // shim is what answers that, not a copywriter.
  const source = readFileSync(path.resolve(__dirname, "../app/(tabs)/food.tsx"), "utf8");
  expect(source).not.toMatch(/check your (internet )?connection/i);
  expect(source).not.toMatch(/reload the page/i);
});
