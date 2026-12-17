/**
 * The storefront's independent settle, and three facts the web withholds.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Product, Review, Vendor, VendorProfile } from "@shared/types";

// Above the `jest.mock` calls: babel hoists every one of them over the
// imports, so lexical order here is readability, and `import/first` is
// right to insist on it.

import StorefrontScreen from "../app/storefront/[vendor]";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ vendor: "dadis-kitchen" }),
}));

const mockState = {
  vendor: undefined as Vendor | undefined,
  profile: undefined as VendorProfile | undefined,
  products: [] as Product[],
  productsError: null as Error | null,
  reviews: [] as Review[],
  reviewsError: null as Error | null,
};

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

jest.mock("@/query/storefront", () => ({
  useVendorBySlug: () => ({ data: mockState.vendor, isPending: false, error: null, refetch: jest.fn() }),
  useVendorProfile: () => ({ data: mockState.profile, isPending: false, error: null }),
  useVendorProducts: () => ({
    data: mockState.products,
    isPending: false,
    error: mockState.productsError,
    refetch: jest.fn(),
  }),
  useVendorReviews: () => ({
    data: mockState.reviews,
    isPending: false,
    error: mockState.reviewsError,
    refetch: jest.fn(),
  }),
}));


function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((n) => n.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join("");
}

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<StorefrontScreen />);
  });
  return tree;
}

const vendor = {
  id: "vd1",
  slug: "dadis-kitchen",
  name: "Dadi's Kitchen",
  location: "Sector 35, Chandigarh",
  rating: 0,
  reviewCount: 0,
  bio: "Two generations of pickles.",
} as unknown as Vendor;

const profile = {
  knownFor: [],
  languages: [],
  workingDays: [],
  acceptsCustomOrders: false,
  fssaiVerified: false,
  identityVerified: false,
  addressVerified: false,
  photos: [],
  trust: { score: 40, tier: "building", signals: [] },
  achievements: [],
  stats: {
    ordersDelivered: 0,
    cancellationRate: null,
    monthsActive: 0,
    rating: 0,
    reviewCount: 0,
    followerCount: 0,
  },
} as unknown as VendorProfile;

beforeEach(() => {
  mockState.vendor = vendor;
  mockState.profile = profile;
  mockState.products = [];
  mockState.productsError = null;
  mockState.reviews = [];
  mockState.reviewsError = null;
});

test("a failed reviews read costs the review list, not the kitchen's page", () => {
  // The web awaits four readers in one `Promise.all` and they do not fail
  // alike: only `getVendorProfile` swallows, `getVendorAvailability`
  // never rejects, and the other two throw — so one slow reviews call
  // takes the whole storefront.
  mockState.reviewsError = new Error("timeout");
  const out = textOf(render());
  expect(out).toContain("Dadi's Kitchen");
  expect(out).toContain("Two generations of pickles.");
  expect(out).toContain("The rest of this page is fine");
});

test("a failed listings read is its own notice, and the profile still renders", () => {
  mockState.productsError = new Error("timeout");
  const out = textOf(render());
  expect(out).toContain("Dadi's Kitchen");
  expect(out).toContain("could not load this shop's listings");
  // Never the empty state over a failed read.
  expect(out).not.toContain("Nothing listed yet");
});

test("no reviews is New HomeKrafter, never 0.0 out of five", () => {
  expect(textOf(render())).toContain("New HomeKrafter");
  expect(textOf(render())).not.toContain("0.0");
});

test("custom orders are stated even when no policy text was written", () => {
  // The web renders `acceptsCustomOrders && customOrderPolicy && …`, so a
  // kitchen that ticked the box and wrote nothing says nothing about
  // custom orders anywhere on its page. The fact is what a buyer acts on.
  mockState.profile = { ...profile, acceptsCustomOrders: true } as VendorProfile;
  const out = textOf(render());
  expect(out).toContain("Custom orders");
  expect(out).toContain("takes custom orders");
});

test("the stats block has three rows once anything has shipped", () => {
  // "On Homekrafted" is unconditional inside the ordersDelivered gate,
  // and a null cancellation rate is an unknown rate rather than a
  // perfect one — omitted, never printed as 0%.
  mockState.profile = {
    ...profile,
    stats: { ...profile.stats, ordersDelivered: 12, monthsActive: 14 },
  } as VendorProfile;
  const out = textOf(render());
  expect(out).toContain("Orders delivered");
  expect(out).toContain("On Homekrafted");
  expect(out).toContain("1 yr");
  expect(out).not.toContain("Cancelled");
});

test("a kitchen's reply to a review is shown to the buyer reading it", () => {
  // `sellerReply` is written and displayed read-only in /seller/reviews
  // and rendered on no buyer-facing surface — so a HomeKrafter can answer
  // a review nobody who reads the review will ever see.
  mockState.reviews = [
    {
      id: "rv1",
      targetType: "vendor",
      targetId: "vd1",
      userName: "Ananya",
      rating: 5,
      body: "The thokku is exactly like my grandmother's.",
      createdAt: "2026-09-01",
      helpfulCount: 0,
      verifiedPurchase: true,
      sellerReply: { body: "Thank you — that means a lot.", createdAt: "2026-09-02" },
    } as unknown as Review,
  ];
  const out = textOf(render());
  expect(out).toContain("Reply from the maker");
  expect(out).toContain("that means a lot");
});

test("the trust score is never rendered as a bare number", () => {
  // The tier plus the signals, met and unmet. A platform-invented metric
  // with no working shown is one nobody can act on.
  mockState.profile = {
    ...profile,
    trust: {
      score: 73,
      tier: "established",
      signals: [{ key: "fssai", label: "FSSAI licence on file", earned: true, detail: "", weight: 1 }],
    },
  } as unknown as VendorProfile;
  const out = textOf(render());
  expect(out).toContain("established");
  expect(out).toContain("FSSAI licence on file");
  expect(out).not.toContain("73");
});

test("nothing on this screen reads a pickup address", () => {
  // Enforced separately by test/vendor-privacy.spec.ts; asserted here too
  // because this is the screen most likely to grow one.
  //
  // Comments stripped first — the repo's own structural-spec rule, and
  // this file is why it exists: the screen's doc comment *says*
  // "`fssaiNumber` is absent from the public payload", and a scan that
  // counts prose as code failed on the sentence promising the thing it
  // was checking for.
  const source = readFileSync(path.resolve(__dirname, "../app/storefront/[vendor].tsx"), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  expect(source).not.toMatch(/pickup(AddressLine|City|Pincode|State)/);
  expect(source).not.toMatch(/fssaiNumber/);
});
