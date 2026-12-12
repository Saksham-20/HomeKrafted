/**
 * The occasions hub's three sections, and the one the web double-counts.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Collection, Occasion, Product } from "@shared/types";

// Above the `jest.mock` calls: babel hoists them over the imports, so
// lexical order here is readability and `import/first` is right.
import CollectionsScreen from "../app/collections/index";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

const mockState = {
  occasions: [] as Occasion[],
  collections: [] as Collection[],
  products: [] as Product[],
};

jest.mock("@/query/catalogue", () => ({
  useOccasions: () => ({ data: mockState.occasions, isPending: false, error: null, refetch: jest.fn() }),
  useCollections: () => ({ data: mockState.collections, isPending: false, error: null }),
  // The row previews what is filed under an occasion. It reads the
  // catalogue the browse tabs already fetched, and is deliberately
  // additive — every case below runs with none of it.
  useAllProducts: () => ({ data: mockState.products, isPending: false, error: null }),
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
  }),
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
    tree = create(<CollectionsScreen />);
  });
  return tree;
}

const soon = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const diwali = { id: "oc1", slug: "diwali", name: "Diwali", celebratedOn: soon } as unknown as Occasion;
// `null` — or, over the wire, `undefined` — is EVERGREEN, not missing. A
// birthday has no season, and a countdown on one invents an urgency.
const birthday = { id: "oc2", slug: "birthdays", name: "Birthdays" } as unknown as Occasion;

beforeEach(() => {
  mockState.occasions = [];
  mockState.collections = [];
  mockState.products = [];
});

test("a dated occasion gets a countdown and an undated one does not", () => {
  mockState.occasions = [diwali, birthday];
  const out = textOf(render());
  expect(out).toContain("Coming up");
  expect(out).toContain("Diwali");
  expect(out).toContain("Any time");
  expect(out).toContain("Birthdays");
});

test("a guide attached to an occasion on this screen is not listed twice", () => {
  // The web's "Gift guides" section renders every Collection, including
  // ones already attached to an occasion under "Coming up" — so a Diwali
  // guide appears twice on one screen, and the second appearance is also
  // where the home page's seasonal band already sends people.
  mockState.occasions = [diwali];
  mockState.collections = [
    { id: "cl1", slug: "diwali-picks", title: "Diwali picks", occasionId: "oc1", productIds: [] } as unknown as Collection,
  ];
  const out = textOf(render());
  expect(out).toContain("Diwali");
  expect(out).not.toContain("Diwali picks");
  expect(out).not.toContain("Gift guides");
});

test("a standalone guide is still listed — occasionId is optional", () => {
  mockState.occasions = [diwali];
  mockState.collections = [
    { id: "cl2", slug: "under-999", title: "Thank-you gifts", productIds: [] } as unknown as Collection,
  ];
  const out = textOf(render());
  expect(out).toContain("Gift guides");
  expect(out).toContain("Thank-you gifts");
});

test("a guide whose occasion is NOT on this screen is still listed", () => {
  // A passed occasion is kept out of both lists, so its guide is the only
  // route to it — dropping that would hide the guide entirely.
  mockState.occasions = [diwali];
  mockState.collections = [
    { id: "cl3", slug: "holi-picks", title: "Holi picks", occasionId: "oc-past", productIds: [] } as unknown as Collection,
  ];
  expect(textOf(render())).toContain("Holi picks");
});

test("an empty calendar is a shorter page, never a blank one", () => {
  const out = textOf(render());
  expect(out).toContain("Nothing is coming up");
  expect(out).toContain("Browse gifts");
});
