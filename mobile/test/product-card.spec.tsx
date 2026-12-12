/**
 * The four claims a product card must not make.
 *
 * Each one shipped wrong on the web at some point, and each is the kind
 * of thing that reads as fine in review — a rating of 0.0, a second
 * crossed-out number, a badge on every card, a "✓" the server never
 * agreed to. Rendering the component is the only way to catch them.
 */

import renderer, { type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Product } from "@shared/types";

import { ProductCard } from "@/components/ProductCard";

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((node) => node.props.children)
    .filter((child): child is string | number => typeof child === "string" || typeof child === "number")
    // Joined with "" and not " ": JSX renders `{n} {noun}` as the three
    // children ["1", " ", "dish"], so the separator is already in the
    // tree. Adding another turns "1 dish" into "1  dish" and the
    // assertion below fails on a string the screen never shows.
    .join("");
}

const base = {
  id: "pr1",
  slug: "mango-thokku",
  name: "Mango Thokku",
  description: "",
  vendorId: "vd1",
  categoryId: "ct1",
  images: [],
  tags: [],
  dietary: [],
  rating: 0,
  reviewCount: 0,
  defaultWeightSku: "sku1",
  weightOptions: [{ sku: "sku1", label: "250 g", price: 240, mrp: 240 }],
} as unknown as Product;

function render(product: Product, props: Record<string, unknown> = {}) {
  let tree!: ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <ProductCard product={product} makerName="Dadi's Kitchen" width={180} {...props} />,
    );
  });
  return tree;
}

test("no reviews is not a rating of zero", () => {
  // "★ 0.0 (0)" reads as "rated zero out of five" — the worst possible
  // score, shown to every listing on its first day.
  const out = textOf(render(base));
  expect(out).toContain("New");
  expect(out).not.toContain("0.0");
});

test("a real rating is shown as one", () => {
  const out = textOf(render({ ...base, rating: 4.9, reviewCount: 204 }));
  expect(out).toContain("★ 4.9 (204)");
});

test("only one crossed-out number, ever", () => {
  // Three prices exist on a discounted listing; showing `mrp` beside a
  // struck `price` puts two crossed-out numbers next to one real one,
  // which reads as a trick. A storefront sale drops `mrp` entirely.
  const onSale = {
    ...base,
    weightOptions: [{ sku: "sku1", label: "250 g", price: 240, mrp: 300, salePrice: 190 }],
  } as unknown as Product;
  const out = textOf(render(onSale));
  expect(out).toContain("₹190");
  expect(out).toContain("₹240");
  expect(out).not.toContain("₹300");
});

test("an mrp above the price still shows when no storefront sale is running", () => {
  const discounted = {
    ...base,
    weightOptions: [{ sku: "sku1", label: "250 g", price: 240, mrp: 300 }],
  } as unknown as Product;
  const out = textOf(render(discounted));
  expect(out).toContain("₹240");
  expect(out).toContain("₹300");
});

test("the discount pill is read off the server, never derived", () => {
  // The purchase panel derives a percentage from mrp when the field is
  // absent; the card does not, and the difference is the whole point. A
  // card that derived it would print "20% off" beside a storefront sale
  // the kitchen never declared, on the screen where a shopper compares
  // kitchens.
  const derivable = {
    ...base,
    weightOptions: [{ sku: "sku1", label: "250 g", price: 240, mrp: 300 }],
  } as unknown as Product;
  expect(textOf(render(derivable))).not.toContain("% off");

  const declared = { ...derivable, discountPct: 20 } as unknown as Product;
  expect(textOf(render(declared))).toContain("20% off");
});

test("a listing nobody asked about carries no pre-order badge", () => {
  // `preOrderLabel` reads the LISTING's own prepTimeMins and never falls
  // back to the kitchen's 90-minute default — a badge every card carries
  // is decoration.
  expect(textOf(render(base))).not.toContain("Pre-order");
  expect(textOf(render({ ...base, prepTimeMins: 30 } as Product))).not.toContain("Pre-order");
  expect(textOf(render({ ...base, prepTimeMins: 2880 } as Product))).toContain("Pre-order · 2 days");
});

test("sold out is a statement, not a button that 400s", () => {
  const tree = render(base, { soldOut: true, onAdd: () => {} });
  expect(textOf(tree)).toContain("Sold out");
  // Sixteen live listings sit at stock: 0. A "+" that fails and then says
  // "✓" is what this card shipped until 2026-09-03.
  expect(textOf(tree)).not.toContain("+");
});

test("a refusal is shown, never swallowed", () => {
  const out = textOf(render(base, { onAdd: () => {}, addError: "Sign in to add things to your cart." }));
  expect(out).toContain("Sign in to add things to your cart.");
});

test("the card is only pressable when it has somewhere to go", () => {
  const withHref = render(base, { onOpen: () => {} });
  const without = render(base);
  const linked = withHref.root.findAll((n) => n.props.accessibilityRole === "link");
  const unlinked = without.root.findAll((n) => n.props.accessibilityRole === "link");
  expect(linked.length).toBeGreaterThan(0);
  expect(unlinked).toHaveLength(0);
});
