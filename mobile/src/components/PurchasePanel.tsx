/**
 * The buy controls: size, quantity, prices, and what stops a press.
 *
 * **The selected size is `purchasableSku`, not `defaultWeightSku` — and
 * that is a correction to the web, not a port of it.** `ProductGridCard`
 * adds `purchasableSku(product)` (the default size when it has stock,
 * otherwise the first size that does); `ProductPurchasePanel` opens on
 * `useState(product.defaultWeightSku)`. So a listing whose default size
 * is at `stock: 0` while its second size has stock renders a working "+"
 * on the grid and, when opened, a detail page pre-selected to the dead
 * size: "Sold out", a disabled Add, a disabled stepper. The card and the
 * page disagree about whether the same listing can be bought, and the
 * page is the one that is wrong. Sixteen live listings sit at `stock: 0`
 * today, so this is a real state and not a theoretical one.
 *
 * **`Product.isAvailable` is read here, and on the web it is read
 * nowhere in this area.** CLAUDE.md's rule is that there are two
 * different is-this-visible switches and a buyer needs **both** to pass:
 * `moderationStatus` is the admin's and is applied server-side by the
 * fetch, and `isAvailable` is the kitchen's own "am I making this
 * today". A grep across the web's product components finds one hit, and
 * it is inside `generateMetadata`. So an unavailable listing renders a
 * live Add to cart and the refusal arrives only from the server — a
 * whole state with no client branch, on the screen where somebody
 * decides to buy. It is a first-class reason here, and it is stated
 * rather than merely disabling the control: "not being made today" and
 * "sold out" are different sentences and the kitchen can act on only one
 * of them.
 *
 * **Three prices, two shown — and the `weight &&` guard is
 * load-bearing.** `showStruck` is
 * `Boolean(weight && struck !== undefined && struck > payable)`. A
 * listing with no sizes at all has `weight === undefined`, and without
 * that first clause `struck` reads off `undefined?.mrp` and the
 * comparison quietly becomes `undefined > 0`.
 *
 * **The discount percentage is derived here and read on the card, and
 * the two are deliberately different.** `ProductCard` renders the pill
 * only when the server set `Product.discountPct` — the card is a
 * comparison surface and must not invent a sale. The panel falls back to
 * `(mrp - price) / mrp` for the size actually selected, because here the
 * two numbers are on screen together and the percentage is arithmetic the
 * reader can check rather than a claim about a storefront sale.
 *
 * **`onAdd` is optional, and without it no button renders.** Same rule as
 * `ProductCard`: a control with nothing behind it is the defect the
 * "Make it a gift" block shipped for months — three `<span>`s that looked
 * like controls and did nothing. The cart lands in A4 and supplies it
 * then; until then this screen informs and does not pretend to sell.
 */
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { formatCurrency, formatDate } from "@shared/format";
import { preOrderLabel } from "@shared/pre-order";
import { purchasableSku } from "@shared/cart/purchasable-sku";
import {
  EMPTY_GIFT_INTENT,
  hasGiftIntent,
  type GiftIntent,
} from "@shared/gift/gift-intent-shape";
import type { Product } from "@shared/types";

import { writeGiftIntent } from "@/checkout/gift-intent";

import { Badge, Chip, ChipGroup } from "./Chip";
import { Button, IconButton, MIN_TAP } from "./Button";
import { Eyebrow } from "./Eyebrow";
import { Field } from "./Field";
import { Notice } from "./Notice";
import { Text } from "./Text";
import { Checkbox } from "./Checkbox";
import { colors, space } from "@/theme";

export interface PurchasePanelProps {
  product: Product;
  /** Supplied in A4. Absent means no add control — never a dead one. */
  onAdd?: (sku: string, quantity: number, personalisation?: string) => Promise<void>;
}

export function PurchasePanel({ product, onAdd }: PurchasePanelProps) {
  const [selectedSku, setSelectedSku] = useState(
    // The card's choice, so the two cannot disagree. `?? defaultWeightSku`
    // covers the every-size-sold-out case, where there is nothing
    // purchasable and the panel still has to render a selected size to
    // show a price against.
    () => purchasableSku(product) ?? product.defaultWeightSku,
  );
  const [quantity, setQuantity] = useState(1);
  /** G4 (2026-12-13): the words for a personalisable listing; blank buys it plain. */
  const [words, setWords] = useState("");
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  /**
   * The "Make it a gift" block, and it is a real control here from the
   * first day.
   *
   * On the web these were three `<span>`s for months: they looked like
   * controls, the copy above them promised a message card and gift wrap
   * "at checkout", and pressing one did nothing — while `giftWrap` was a
   * real column on both `CartItem` and `OrderItem` that **nothing
   * anywhere ever set**. So the page made three promises and kept one and
   * a half.
   *
   * The store is the app's own (memory, per launch). The web's reads
   * `sessionStorage` and is refused by Metro, because on Hermes that
   * swallows every one of these choices in silence — which would be the
   * same defect again, wearing the fix's clothes.
   */
  const [gift, setGift] = useState<GiftIntent>(EMPTY_GIFT_INTENT);

  const weight = product.weightOptions.find((w) => w.sku === selectedSku);
  const stock = weight?.stock ?? 0;
  const soldOut = stock <= 0;
  // The kitchen's own switch, distinct from the admin's. Absent reads as
  // available: `isAvailable` is optional on a pre-M12 payload and a
  // listing nobody has answered for is not one that has been switched off.
  const notMakingToday = product.isAvailable === false;
  // The maker is taking a break (2026-12-13); the server sends the day only while it is ahead.
  const backOn = product.vendorBackOn;
  const unavailable = notMakingToday || Boolean(backOn);

  const payable = weight ? (weight.salePrice ?? weight.price) : 0;
  const struck = weight?.salePrice !== undefined ? weight.price : weight?.mrp;
  const showStruck = Boolean(weight && struck !== undefined && struck > payable);
  const discountPct =
    product.discountPct ??
    (weight && weight.mrp > weight.price
      ? Math.round(((weight.mrp - weight.price) / weight.mrp) * 100)
      : 0);

  const preOrder = preOrderLabel(product);

  function toggleGift(key: "wrap" | "messageCard" | "shipToRecipient") {
    setGift((current) => {
      const next = { ...current, [key]: !current[key] };
      // Turning the card off drops the message with it, so a line typed
      // and then un-asked-for does not reappear at checkout.
      if (key === "messageCard" && !next.messageCard) next.message = "";
      return next;
    });
    setAdded(false);
  }

  function selectSize(sku: string, sizeStock: number) {
    setSelectedSku(sku);
    setAdded(false);
    setAddError(null);
    // A quantity chosen for a 20-stock size must not ride over to a
    // 2-stock one and be refused on press.
    setQuantity((q) => Math.max(1, Math.min(q, Math.max(1, sizeStock))));
  }

  async function handleAdd() {
    if (!onAdd || soldOut || unavailable || adding) return;
    setAdding(true);
    setAddError(null);
    try {
      await onAdd(selectedSku, quantity, words.trim() || undefined);
      // Written on add, not on every toggle: the hand-off is about *this
      // order*, so somebody who plays with the switches and leaves does
      // not find checkout pre-ticked next time.
      writeGiftIntent(gift);
      // "Added ✓" waits for the server. Before 2026-09-03 the web said it
      // over a cart that had not changed, on every listing at stock 0.
      setAdded(true);
    } catch (cause) {
      setAddError(cause instanceof Error ? cause.message : "We could not add that. Try again.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <View style={styles.panel}>
      <View style={styles.priceRow}>
        <Text variant="h2" color="terracotta">
          {formatCurrency(payable)}
        </Text>
        {showStruck && struck !== undefined ? (
          <Text variant="body" color="muted" style={styles.struck}>
            {formatCurrency(struck)}
          </Text>
        ) : null}
        {discountPct > 0 ? <Badge tone="terracotta">{`${discountPct}% off`}</Badge> : null}
        {preOrder ? <Badge tone="pine">{preOrder}</Badge> : null}
      </View>
      {/* Legal Metrology: the price shown is the whole price. */}
      <Text variant="small" color="muted">
        Inclusive of all taxes
      </Text>

      {product.weightOptions.length > 1 ? (
        <View style={styles.group}>
          <Eyebrow>Size</Eyebrow>
          <ChipGroup label="Choose a size">
            {product.weightOptions.map((option) => (
              <Chip
                key={option.sku}
                selected={option.sku === selectedSku}
                // A size at zero is shown and unpressable, never hidden —
                // "they make a 1 kg jar and it is out" is a fact worth
                // having, and a size list that shrinks reads as a
                // different listing.
                disabled={option.stock <= 0}
                onPress={() => selectSize(option.sku, option.stock)}
              >
                {option.stock <= 0 ? `${option.label} · out` : option.label}
              </Chip>
            ))}
          </ChipGroup>
        </View>
      ) : null}

      {backOn ? (
        <Notice tone="info">
          {`This ${product.kind === "food" ? "kitchen" : "maker"} is taking a break and is back on ${formatDate(backOn, { day: "numeric", month: "long" })}. You can order then.`}
        </Notice>
      ) : notMakingToday ? (
        // Named, not merely disabled. "Not being made today" is the
        // kitchen's own switch and is a different sentence from "sold
        // out" — one of them comes back tomorrow.
        <Notice tone="info">
          {product.kind === "craft"
            ? "This maker isn't taking orders for this today. Follow them to hear when it's back."
            : "This kitchen isn't making this today. Follow them to hear when it's back."}
        </Notice>
      ) : soldOut ? (
        <Notice tone="info">
          {product.weightOptions.some((o) => o.stock > 0)
            ? "That size is sold out — pick another."
            : "Sold out for now."}
        </Notice>
      ) : null}

      {onAdd && !soldOut && !unavailable && product.isPersonalisable ? (
        <Field
          label={product.personalisationPrompt ?? "Personalise it"}
          value={words}
          onChangeText={(next) => {
            setWords(next);
            setAdded(false);
          }}
          maxLength={product.personalisationMaxChars ?? 200}
          example="Leave blank to buy it as it is"
          help={
            product.personalisationFee
              ? `Adds ${formatCurrency(product.personalisationFee)} per item. The maker puts it on exactly as you type it.`
              : "The maker puts it on exactly as you type it."
          }
        />
      ) : null}

      {onAdd && !soldOut && !unavailable ? (
        <View style={styles.buyRow}>
          <View style={styles.stepper}>
            <IconButton
              label="One fewer"
              onPress={() => setQuantity((q) => Math.max(1, q - 1))}
              icon={<Text variant="body">−</Text>}
            />
            <Text variant="body" style={styles.qty}>
              {String(quantity)}
            </Text>
            <IconButton
              label="One more"
              onPress={() => setQuantity((q) => Math.min(stock, q + 1))}
              icon={<Text variant="body">+</Text>}
            />
          </View>
          <Button variant="primary" onPress={() => void handleAdd()} busy={adding} style={styles.add}>
            {added ? "Added ✓" : "Add to cart"}
          </Button>
        </View>
      ) : null}

      {onAdd && !soldOut && !unavailable ? (
        <View style={styles.group}>
          <Eyebrow>Make it a gift</Eyebrow>
          <Text variant="small" color="muted">
            {"Pick what you want and it carries through to checkout — a handwritten card, gift wrap, or sending it straight to someone else's address."}
          </Text>
          {/* Checkboxes, not switches (2026-09-06). Ticking one states an
              intention that **Place order** commits and that is abandoned
              if the buyer walks away — the second of the two kinds
              `Toggle`'s header draws, and the one a switch misreports as
              "this is on now". They carry through to checkout via
              `gift-intent`, which is the same claim in storage form. */}
          <Checkbox
            label="Message card"
            value={gift.messageCard}
            onChange={() => toggleGift("messageCard")}
          />
          {gift.messageCard ? (
            // Asked here rather than only at checkout, because it is
            // written while looking at the thing being gifted. Optional —
            // an empty card is a blank card, not an error.
            <Field
              label="What should the card say?"
              value={gift.message}
              onChangeText={(message) => setGift((current) => ({ ...current, message }))}
              multiline
              numberOfLines={2}
              maxLength={300}
              example="Happy Diwali, Amma — from all of us."
            />
          ) : null}
          <Checkbox label="Gift wrap" value={gift.wrap} onChange={() => toggleGift("wrap")} />
          <Checkbox
            label="Ship to recipient"
            value={gift.shipToRecipient}
            onChange={() => toggleGift("shipToRecipient")}
          />
          {hasGiftIntent(gift) ? (
            <Text variant="small" color="muted" accessibilityLiveRegion="polite">
              {added
                ? "Saved — checkout will have this ready."
                : "Add to cart and checkout will have this ready."}
            </Text>
          ) : null}
        </View>
      ) : null}

      {addError ? <Notice tone="danger">{addError}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.s4 },
  priceRow: { flexDirection: "row", alignItems: "center", gap: space.s3, flexWrap: "wrap" },
  struck: { textDecorationLine: "line-through" },
  group: { gap: space.s2 },
  buyRow: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    borderWidth: 1,
    borderColor: colors.border2,
    borderRadius: 999,
    paddingHorizontal: space.s2,
    minHeight: MIN_TAP,
  },
  // `MIN_TAP`, not the 24 the digits need. The readout sits between two
  // 44pt buttons and a stable width stops "1" → "10" shoving them
  // sideways; picking the floor rather than a tighter number means
  // `a11y-floor.spec.tsx` needs no exception for it, and an allowlist
  // entry is a claim somebody has to keep true.
  qty: { minWidth: MIN_TAP, textAlign: "center" },
  add: { flexGrow: 1 },
});
