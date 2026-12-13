/**
 * Home's two claims: what "most loved" means, and what it never invents.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Collection, Occasion, Product, Vendor } from "@shared/types";

// Above the `jest.mock` calls: babel hoists them over the imports.
import HomeScreen from "../app/(tabs)/index";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

const mockState = {
  recentIds: [] as string[],
  products: [] as Product[],
  vendors: [] as Vendor[],
  occasions: [] as Occasion[],
  collections: [] as Collection[],
};

// The phone's "You looked at these" list (AsyncStorage + a focus hook in the real module).
jest.mock("@/recently-viewed", () => ({
  useRecentlyViewed: () => ({ ids: mockState.recentIds, clear: jest.fn() }),
}));

jest.mock("@/query/catalogue", () => ({
  coordsKey: () => null,
  useAllProducts: () => ({ data: mockState.products, isPending: false, error: null, refetch: jest.fn() }),
  useVendors: () => ({ data: mockState.vendors, isPending: false, error: null }),
  useOccasions: () => ({ data: mockState.occasions, isPending: false, error: null }),
  useCollections: () => ({ data: mockState.collections, isPending: false, error: null }),
  useCategories: () => ({ data: [], isPending: false, error: null }),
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
    tree = create(<HomeScreen />);
  });
  return tree;
}

function product(over: Partial<Product>): Product {
  return {
    id: "p",
    slug: "p",
    name: "Item",
    vendorId: "vd1",
    categoryId: "ct1",
    occasionIds: [],
    dietary: [],
    tags: [],
    images: [],
    rating: 0,
    reviewCount: 0,
    description: "",
    defaultWeightSku: "s",
    weightOptions: [{ sku: "s", label: "One", price: 200, mrp: 200, stock: 3 }],
    ...over,
  } as unknown as Product;
}

const source = readFileSync(path.resolve(__dirname, "../app/(tabs)/index.tsx"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:])\/\/.*$/gm, "$1");

beforeEach(() => {
  mockState.recentIds = [];
  mockState.products = [];
  mockState.vendors = [{ id: "vd1", name: "Dadi's Kitchen" } as unknown as Vendor];
  mockState.occasions = [];
  mockState.collections = [];
});

test("an unreviewed listing is never 'ordered again and again'", () => {
  // It carries `rating: 0`, so sorting the raw catalogue by rating ranks
  // new listings last and ties every zero at the front. A rail called
  // "most loved" has to be listings somebody loved.
  mockState.products = [product({ id: "new", name: "Brand new jar" })];
  const out = textOf(render());
  expect(out).not.toContain("Ordered again and again");
  expect(out).not.toContain("Brand new jar");
});

test("a reviewed listing is, and the best-rated leads", () => {
  mockState.products = [
    product({ id: "a", name: "Good jar", rating: 4.2, reviewCount: 8 }),
    product({ id: "b", name: "Better jar", rating: 4.9, reviewCount: 3 }),
    product({ id: "c", name: "Unrated jar" }),
  ];
  const out = textOf(render());
  expect(out).toContain("Ordered again and again");
  expect(out.indexOf("Better jar")).toBeLessThan(out.indexOf("Good jar"));
  expect(out).not.toContain("Unrated jar");
});

test("the seasonal band appears only inside the six-week window", () => {
  const far = new Date(Date.now() + 120 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  mockState.occasions = [
    { id: "oc1", slug: "diwali", name: "Diwali", celebratedOn: far } as unknown as Occasion,
  ];
  // A banner that is always there is furniture, and nobody reads
  // furniture — `SEASONAL_BANNER_DAYS` is 42.
  expect(textOf(render())).not.toContain("Diwali");

  const soon = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  mockState.occasions = [
    { id: "oc1", slug: "diwali", name: "Diwali", celebratedOn: soon } as unknown as Occasion,
  ];
  expect(textOf(render())).toContain("Diwali");
});

test("an evergreen occasion never gets a countdown band", () => {
  // No date is evergreen, not missing. A birthday has no season and
  // giving it a countdown invents an urgency it does not have.
  mockState.occasions = [
    { id: "oc2", slug: "birthdays", name: "Birthdays" } as unknown as Occasion,
  ];
  expect(textOf(render())).not.toContain("Birthdays");
});

test("the screen invents no number about itself", () => {
  // There is no "200+ home chefs" strip on the web and there is none
  // here. Every figure comes from the catalogue already fetched.
  expect(source).not.toMatch(/\d[\d,]*\+\s*(home|kitchens|makers|chefs|orders|customers)/i);
  expect(source).not.toMatch(/happy customers|trusted by/i);
});

test("Home does not repeat the tab bar's question as a hero", () => {
  // The split-screen landing's entire job is asking food-or-gifts, and
  // the tab bar asks it better, permanently, in less space. The two
  // entries here are a way in, not the page's reason to exist — so
  // something else has to be above them.
  mockState.products = [product({ id: "a", rating: 5, reviewCount: 9, name: "Loved jar" })];
  const out = textOf(render());
  expect(out).toContain("Homemade food");
  expect(out).toContain("Handcrafted gifts");
  expect(out).toContain("Ordered again and again");
});

test("snacks are labelled as WhatsApp before anybody taps in", () => {
  // No cart on any surface. Saying so on the way in is cheaper than
  // finding out at the end of a list.
  expect(textOf(render())).toContain("send it on WhatsApp");
});

test("a new craft catalogue still fills the gifts rail, featured first", () => {
  // Production starts with no reviews; a reviewed-only rail would be empty.
  mockState.products = [
    product({ id: "c1", name: "Plain coaster", kind: "craft" }),
    product({ id: "c2", name: "Featured tote", kind: "craft", featured: true } as Partial<Product>),
  ];
  const out = textOf(render());
  expect(out).toContain("Artisan Creations");
  expect(out.indexOf("Featured tote")).toBeLessThan(out.indexOf("Plain coaster"));
});

test("what this phone looked at comes back, newest first, and only while it can be bought", () => {
  mockState.products = [
    product({ id: "old", name: "Older look" }),
    product({ id: "new", name: "Newer look" }),
    product({ id: "gone", name: "Sold out look", weightOptions: [{ sku: "s", label: "One", price: 1, mrp: 1, stock: 0 }] } as Partial<Product>),
  ];
  mockState.recentIds = ["new", "gone", "old"];
  const out = textOf(render());
  expect(out).toContain("You looked at these");
  expect(out.indexOf("Newer look")).toBeLessThan(out.indexOf("Older look"));
  expect(out).not.toContain("Sold out look");
});

test("one look is not a shelf", () => {
  mockState.products = [product({ id: "only", name: "Single look" })];
  mockState.recentIds = ["only"];
  expect(textOf(render())).not.toContain("You looked at these");
});
