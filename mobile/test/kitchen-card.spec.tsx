/**
 * What a kitchen card may not claim.
 *
 * The Food tab's primary object, and the one place on the app where a
 * wrong statement reaches somebody's plate — so all four assertions below
 * are the same rule wearing different clothes: **absence is said as
 * absence.**
 */

import renderer, { type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Kitchen } from "@shared/kitchens";
import type { Product, Vendor } from "@shared/types";

import { KitchenCard } from "@/components/KitchenCard";

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((node) => node.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    // Joined with "" and not " ": JSX renders `{n} {noun}` as the three
    // children ["1", " ", "dish"], so the separator is already in the
    // tree. Adding another turns "1 dish" into "1  dish" and the
    // assertion below fails on a string the screen never shows.
    .join("");
}

const vendor = {
  id: "vd1",
  slug: "dadis-kitchen",
  name: "Dadi's Kitchen",
  location: "Sector 35, Chandigarh",
  bio: "Pickles the way my grandmother made them.",
  rating: 0,
  reviewCount: 0,
} as unknown as Vendor;

const dish = {
  id: "pr1",
  slug: "mango-thokku",
  name: "Mango Thokku",
  images: [],
  defaultWeightSku: "sku1",
  weightOptions: [{ sku: "sku1", label: "250 g", price: 240, mrp: 240 }],
} as unknown as Product;

function render(kitchen: Partial<Kitchen>) {
  const full: Kitchen = {
    vendor,
    dishes: [dish],
    makes: ["Pickles"],
    allVegetarian: false,
    ...kitchen,
  } as Kitchen;
  let tree!: ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <KitchenCard kitchen={full} width={340} onOpenStorefront={() => {}} onOpenDish={() => {}} />,
    );
  });
  return tree;
}

test("an unreviewed kitchen is New, not zero out of five", () => {
  const out = textOf(render({}));
  expect(out).toContain("New kitchen");
  expect(out).not.toContain("0.0");
});

test("a rated kitchen states its rating with units for a screen reader", () => {
  const rated = { ...vendor, rating: 4.9, reviewCount: 204 } as Vendor;
  const tree = render({ vendor: rated });
  expect(textOf(tree)).toContain("★ 4.9 (204)");
  // "4.9 (204)" on its own is a number pair with no units.
  const labelled = tree.root.findAll(
    (n) => typeof n.props.accessibilityLabel === "string" && n.props.accessibilityLabel.includes("out of 5"),
  );
  expect(labelled.length).toBeGreaterThan(0);
});

test("no distance is printed when we were not told where the buyer is", () => {
  // Absent means "we do not know", never "far" — location is never a gate.
  expect(textOf(render({}))).not.toContain("away");
  expect(textOf(render({ distanceLabel: "2.4 km" }))).toContain("2.4 km away");
});

test("Pure veg is claimed only when the flag says every listing is", () => {
  expect(textOf(render({ allVegetarian: false }))).not.toContain("Pure veg");
  expect(textOf(render({ allVegetarian: true }))).toContain("Pure veg");
});

test("the dish count agrees with itself, singular and plural", () => {
  expect(textOf(render({ dishes: [dish] }))).toContain("1 dish");
  expect(textOf(render({ dishes: [dish, { ...dish, id: "pr2" } as Product] }))).toContain("2 dishes");
});

test("from-price is omitted rather than guessed", () => {
  expect(textOf(render({}))).not.toContain("from ₹");
  expect(textOf(render({ fromPrice: 240 }))).toContain("from ₹240");
});

test("the dish tiles are their own destinations", () => {
  // No whole-card press: an overlay would swallow every one of them.
  const opened: string[] = [];
  let tree!: ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <KitchenCard
        kitchen={{ vendor, dishes: [dish], makes: [], allVegetarian: false, deliverable: true } as Kitchen}
        width={340}
        onOpenStorefront={() => opened.push("storefront")}
        onOpenDish={(slug) => opened.push(slug)}
      />,
    );
  });
  const dishTile = tree.root.find(
    (n) => n.props.accessibilityLabel === "Mango Thokku, ₹240",
  );
  renderer.act(() => {
    dishTile.props.onPress();
  });
  expect(opened).toEqual(["mango-thokku"]);
});
