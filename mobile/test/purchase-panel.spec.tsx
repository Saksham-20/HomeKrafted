/**
 * Where the web's card and its detail page disagree, and the switch
 * neither of them reads.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import type { Product } from "@shared/types";

import { PurchasePanel } from "@/components/PurchasePanel";
import { clearGiftIntent, readGiftIntent } from "@/checkout/gift-intent";

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((n) => n.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join("");
}

const base = {
  id: "p1",
  slug: "mango-thokku",
  name: "Mango Thokku",
  vendorId: "vd1",
  categoryId: "ct1",
  occasionIds: [],
  dietary: [],
  tags: [],
  images: [],
  rating: 0,
  reviewCount: 0,
  description: "",
  defaultWeightSku: "small",
  weightOptions: [{ sku: "small", label: "250 g", price: 200, mrp: 200, stock: 5 }],
} as unknown as Product;

function render(product: Product, onAdd?: (sku: string, q: number) => Promise<void>) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(<PurchasePanel product={product} onAdd={onAdd} />);
  });
  return tree;
}

test("the panel opens on a size that can be bought, not on the default", async () => {
  // The web's divergence: ProductGridCard adds `purchasableSku(product)`
  // and ProductPurchasePanel opens on `defaultWeightSku`. So a listing
  // whose default size is at stock 0 while a second size has stock shows
  // a working "+" on the grid and a dead page when opened.
  const split = {
    ...base,
    defaultWeightSku: "small",
    weightOptions: [
      { sku: "small", label: "250 g", price: 200, mrp: 200, stock: 0 },
      { sku: "large", label: "1 kg", price: 600, mrp: 600, stock: 4 },
    ],
  } as unknown as Product;

  const added: string[] = [];
  const tree = render(split, async (sku) => void added.push(sku));

  // The buyable size's price, not the dead one's.
  expect(textOf(tree)).toContain("₹600");
  expect(textOf(tree)).not.toContain("Sold out for now");

  const add = tree.root
    .findAllByType(RNText)
    .find((n) => n.props.children === "Add to cart");
  expect(add).toBeDefined();
});

test("every size sold out still renders a price and refuses the add", () => {
  const gone = {
    ...base,
    weightOptions: [{ sku: "small", label: "250 g", price: 200, mrp: 200, stock: 0 }],
  } as unknown as Product;
  const out = textOf(render(gone, async () => {}));
  expect(out).toContain("Sold out for now");
  expect(out).not.toContain("Add to cart");
});

test("the kitchen's own switch is a stated reason, not a disabled button", () => {
  // Two different is-this-visible switches and a buyer needs both.
  // `moderationStatus` is the admin's and is applied by the fetch;
  // `isAvailable` is the kitchen's "am I making this today", and a grep
  // across the web's product components finds it read nowhere.
  const off = { ...base, isAvailable: false } as unknown as Product;
  const out = textOf(render(off, async () => {}));
  expect(out).toMatch(/isn't making this today/);
  expect(out).not.toContain("Add to cart");
  // Not the sold-out sentence — one of these comes back tomorrow.
  expect(out).not.toContain("Sold out");
});

test("no onAdd means no add control — never a dead one", () => {
  // The rule the "Make it a gift" block broke for months: three spans
  // that looked like controls and did nothing. The cart lands in A4.
  const out = textOf(render(base));
  expect(out).not.toContain("Add to cart");
  expect(out).toContain("₹200");
});

test("a listing with no sizes at all does not draw a struck price", () => {
  // `showStruck`'s `weight &&` guard is load-bearing: without it `struck`
  // reads off `undefined?.mrp` and the comparison becomes `undefined > 0`.
  const none = { ...base, weightOptions: [] } as unknown as Product;
  const tree = render(none);
  const struck = tree.root
    .findAllByType(RNText)
    .filter((n) => {
      const style = n.props.style;
      const flat = Array.isArray(style) ? style : [style];
      return flat.some((s) => s && s.textDecorationLine === "line-through");
    });
  expect(struck).toHaveLength(0);
});

test("the panel derives a percentage the card refuses to", () => {
  // Deliberately different. The card renders the pill only when the
  // server set `discountPct` — it is a comparison surface and must not
  // invent a sale. Here both numbers are on screen together, so the
  // percentage is arithmetic the reader can check.
  const offer = {
    ...base,
    weightOptions: [{ sku: "small", label: "250 g", price: 200, mrp: 250, stock: 5 }],
  } as unknown as Product;
  const out = textOf(render(offer));
  expect(out).toContain("20% off");
  expect(out).toContain("₹250");
});

test("a size at zero is shown and unpressable, never dropped", () => {
  // "They make a 1 kg jar and it is out" is a fact worth having, and a
  // size list that shrinks reads as a different listing.
  const split = {
    ...base,
    weightOptions: [
      { sku: "small", label: "250 g", price: 200, mrp: 200, stock: 4 },
      { sku: "large", label: "1 kg", price: 600, mrp: 600, stock: 0 },
    ],
  } as unknown as Product;
  expect(textOf(render(split))).toContain("1 kg · out");
});

/**
 * The "Make it a gift" block.
 *
 * On the web these were three `<span>`s for months: they looked like
 * controls, the copy promised a message card and gift wrap "at checkout",
 * and pressing one did nothing — while `giftWrap` was a real column on
 * `CartItem` and `OrderItem` that nothing anywhere ever set.
 */
describe("the gift block", () => {
  /**
   * The gift options are **checkboxes**, not switches (2026-09-06):
   * ticking one states an intention that Place order commits and that is
   * abandoned if the buyer walks away, which is the second of the two
   * kinds `Toggle`'s header draws. A switch reads as "this is on now".
   */
  function switchLabelled(tree: ReactTestRenderer, label: string) {
    return tree.root.find(
      (node) =>
        typeof node.type !== "string" &&
        node.props.accessibilityRole === "checkbox" &&
        node.props.accessibilityLabel === label,
    );
  }

  beforeEach(() => clearGiftIntent());

  test("carries the ask to checkout, and only once the add succeeded", async () => {
    const onAdd = jest.fn(async () => undefined);
    const tree = render(base, onAdd);

    await act(async () => switchLabelled(tree, "Gift wrap").props.onPress());
    // Nothing written yet: the hand-off is about *this order*, so playing
    // with the switches and leaving must not pre-tick checkout later.
    expect(readGiftIntent().wrap).toBe(false);

    const [addButton] = tree.root.findAll(
      (node) => typeof node.type !== "string" && node.props.children === "Add to cart",
    );
    await act(async () => addButton.props.onPress());

    expect(readGiftIntent().wrap).toBe(true);
  });

  test("a refused add writes nothing", async () => {
    // "Added ✓" waits for the server, and so does the gift hand-off — a
    // wrap carried into checkout for a line that never entered the cart
    // is an instruction against nothing.
    const onAdd = jest.fn(async () => {
      throw new Error("Only 0 in stock");
    });
    const tree = render(base, onAdd);

    await act(async () => switchLabelled(tree, "Gift wrap").props.onPress());
    const [addButton] = tree.root.findAll(
      (node) => typeof node.type !== "string" && node.props.children === "Add to cart",
    );
    await act(async () => addButton.props.onPress());

    expect(readGiftIntent().wrap).toBe(false);
    expect(textOf(tree)).toContain("Only 0 in stock");
  });

  test("turning the card off drops the message with it", async () => {
    // Otherwise a line typed and then un-asked-for reappears at checkout.
    const tree = render(base, async () => undefined);
    await act(async () => switchLabelled(tree, "Message card").props.onPress());
    const [field] = tree.root.findAllByProps({ label: "What should the card say?" });
    await act(async () => field.props.onChangeText("Happy Diwali"));
    await act(async () => switchLabelled(tree, "Message card").props.onPress());

    const [addButton] = tree.root.findAll(
      (node) => typeof node.type !== "string" && node.props.children === "Add to cart",
    );
    await act(async () => addButton.props.onPress());
    expect(readGiftIntent().message).toBe("");
  });

  test("no add control means no gift block — never three switches that do nothing", () => {
    // The exact shape of the defect this block exists to fix.
    const tree = render(base);
    expect(textOf(tree)).not.toContain("Make it a gift");
  });
});
