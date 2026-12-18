"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Check, Gift, Heart, PenLine, Send, Sparkles, Truck, AlertCircle } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { Button } from "@/components/ui/Button";
import { formatCurrency, formatDate } from "@/lib/format";
import { useCart } from "@/lib/cart/CartContext";
import { addToCartErrorMessage, isOtherMakerError, SOLD_OUT_COPY } from "@/lib/cart/add-error";
import { purchasableSku } from "@/lib/cart/purchasable-sku";
import { useWishlist } from "@/lib/wishlist/WishlistContext";
import { wishlistErrorMessage } from "@/lib/wishlist/wishlist-error";
import { lookupPincode } from "@/lib/api";
import { isPincodeShape } from "@/lib/pincode";
import { splitAllergens } from "@/lib/sell/listing-families";
import {
  EMPTY_GIFT_INTENT,
  hasGiftIntent,
  writeGiftIntent,
  type GiftIntent,
} from "@/lib/gift/gift-intent";
import type { Product } from "@/lib/types";
import { deliverySubtitle, deliveryTitle, pincodeMessage } from "@/lib/product/delivery-copy";
import { useFoodOrdersOpen } from "@/components/food/useFoodOrdersOpen";
import { FoodComingSoonBanner } from "@/components/food/FoodComingSoonBanner";
import { FOOD_BUTTON_LABEL } from "@/lib/food-launch";
import { usePublicSettings } from "@/components/settings/usePublicSettings";
import { ProductGridCard } from "@/components/product/ProductGridCard";
import styles from "./ProductPurchasePanel.module.css";

export interface ProductPurchasePanelProps {
  product: Product;
  crossSells?: Product[];
}

/** The three gift asks, in the order the parcel gets them. */
/* Line icons, not emoji (2026-09-05 design review). An emoji renders in
   whatever colour glyph the visitor's OS ships — a pink bow on a pine
   surface, a red postbox beside grey type — and is the one element on the
   page not drawn in the brand's line weight. Same set as everywhere else. */
const GIFT_OPTIONS: {
  key: "messageCard" | "wrap" | "shipToRecipient";
  icon: typeof PenLine;
  label: string;
}[] = [
  { key: "messageCard", icon: PenLine, label: "Message card" },
  { key: "wrap", icon: Gift, label: "Gift wrap (+₹40)" },
  { key: "shipToRecipient", icon: Send, label: "Ship to recipient" },
];

/**
 * Product detail's purchase controls: weight-option chips, quantity
 * stepper, add-to-cart and wishlist toggle.
 * Add-to-cart wires into the real cart store (M3, `useCart().addItem`);
 * the wishlist heart wires into the real wishlist store (M7a,
 * `useWishlist()`). Weight selection state lives here so the cart wiring
 * has a single, obvious hook-in point (`selectedSku` + `quantity`).
 */
export function ProductPurchasePanel({ product, crossSells = [] }: ProductPurchasePanelProps) {
  const router = useRouter();
  const { addItem, clear } = useCart();
  const { has, toggle } = useWishlist();
  const wishlisted = has(product.id);

  /**
   * "Declared none" and "we never asked" are different claims, and the
   * column cannot tell them apart on its own — an empty array is both. So
   * the listing form stores an explicit `ALLERGEN_NONE`, and it is split
   * back out here: it is the one value that must never be rendered by the
   * "Contains ___" map, which would print "Contains None of these" as a red
   * warning chip saying the opposite of what the maker declared.
   *
   * A listing with neither shows nothing at all, which is correct: silence
   * is what we actually know.
   */
  const { declared: declaredAllergens, saysNone: saysNoAllergens } = splitAllergens(
    product.allergens,
  );

  const isMealPlan =
    product.kind !== "craft" &&
    (product.categoryId === "meals" ||
      product.slug.includes("meal") ||
      product.slug.includes("tiffin") ||
      product.name.toLowerCase().includes("meal") ||
      product.name.toLowerCase().includes("tiffin"));
  /**
   * The size the CARD would add, not the listing's stated default.
   *
   * `ProductGridCard` adds `purchasableSku(product)` — the default size
   * when it has stock, otherwise the first size that does. This panel
   * opened on `defaultWeightSku`, so a listing whose default size is at
   * `stock: 0` while a second size has stock showed a working "+" on the
   * grid and, when opened, a detail page pre-selected to the dead size:
   * "Sold out", a disabled Add, a disabled stepper. The card and the page
   * disagreed about whether the same listing could be bought. Sixteen
   * live listings sit at `stock: 0`, so this is a real state.
   *
   * `?? defaultWeightSku` covers every-size-sold-out, where there is
   * nothing purchasable and the panel still needs a selected size to show
   * a price against.
   */
  const [selectedSku, setSelectedSku] = useState(
    () => purchasableSku(product) ?? product.defaultWeightSku,
  );
  const [quantity, setQuantity] = useState(1);
  /** G4 (2026-12-13): the words for a personalisable listing; blank buys it plain. */
  const [words, setWords] = useState("");
  const personaliseId = useId();
  const [added, setAdded] = useState(false);
  const [adding, setAdding] = useState(false);
  /**
   * The server's refusal, shown where "Added" would have gone. Before
   * 2026-09-03 nothing here could show one: `addItem` swallowed its own
   * rejection and this button said "Added ✓" over a cart that had not
   * changed — on every listing whose size had `stock: 0`.
   */
  const [addError, setAddError] = useState<string | null>(null);
  /**
   * Set when the basket already holds another maker's things. The refusal
   * is a choice, not a dead end — a message alone would leave somebody
   * hunting for the cart page to work out what to empty — so the panel
   * offers to empty and add in one press. An inline two-step in our own
   * type rather than `window.confirm`, the same rule the portals follow.
   */
  const [otherMaker, setOtherMaker] = useState<string | null>(null);
  const [wishlistError, setWishlistError] = useState<string | null>(null);

  const [pincodeInput, setPincodeInput] = useState("");
  const [pincodeStatus, setPincodeStatus] = useState<{
    pincode: string;
    serviced: boolean;
    district?: string;
    message: string;
  } | null>(null);
  const [checkingPincode, setCheckingPincode] = useState(false);

  const verifyPincode = useCallback(
    async (pin: string) => {
      if (!isPincodeShape(pin)) return;
      setCheckingPincode(true);
      try {
        const result = await lookupPincode(pin);
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem("hk_delivery_pincode", pin);
          } catch {}
        }
        const verdict = pincodeMessage(product, pin, result?.district, Boolean(result?.serviced));
        setPincodeStatus({
          pincode: pin,
          serviced: verdict.serviced,
          district: result?.district,
          message: verdict.message,
        });
      } catch {
        setPincodeStatus({
          pincode: pin,
          serviced: false,
          message: `Could not verify serviceability for ${pin}. Try again in a moment.`,
        });
      } finally {
        setCheckingPincode(false);
      }
    },
    [product],
  );

  useEffect(() => {
    let cancelled = false;
    try {
      const stored = window.localStorage.getItem("hk_delivery_pincode");
      if (stored && isPincodeShape(stored)) {
        queueMicrotask(() => {
          if (!cancelled) {
            setPincodeInput(stored);
            void verifyPincode(stored);
          }
        });
      }
    } catch {
      // LocalStorage access fallback
    }
    return () => {
      cancelled = true;
    };
  }, [verifyPincode]);

  /**
   * The "Make it a gift" block (see `lib/gift/gift-intent.ts`). These
   * three were `<span>`s until now: they looked like controls, the copy
   * above them promised a message card and gift wrap "at checkout", and
   * pressing one did nothing. They are toggles now, and what they set is
   * carried into checkout on add-to-cart.
   */
  const [gift, setGift] = useState<GiftIntent>(EMPTY_GIFT_INTENT);
  const messageFieldId = useId();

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

  // The mobile sticky bar (M37): on a phone the in-flow Add to cart
  // scrolls away under the description, and the one action the page
  // exists for stops being reachable. The bar shows only while the real
  // button is off-screen — an IntersectionObserver on the buy row, not a
  // scroll listener — and only below the 640 rail (the CSS hides it
  // above; the observer runs harmlessly). Appearance is a CSS
  // transition, so the global reduced-motion floor already covers it.
  const buyRowRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLDivElement | null>(null);
  const [buyRowVisible, setBuyRowVisible] = useState(true);

  useEffect(() => {
    const el = buyRowRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setBuyRowVisible(entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The site-wide cart bar (`components/cart/CartBar`) docks to the
  // bottom edge too. While this sticky bar is showing, it publishes its
  // height as `--hk-dock-h` on the root so the cart bar sits above it
  // instead of on top of it. Measured, not hardcoded — the bar's height
  // is a function of the button and the safe-area inset. A genuinely
  // dynamic value, so this is the one place an inline custom property is
  // the right tool; it is cleared on unmount so no other page inherits it.
  useEffect(() => {
    const root = document.documentElement;
    const h = !buyRowVisible ? (stickyRef.current?.offsetHeight ?? 0) : 0;
    if (h > 0) root.style.setProperty("--hk-dock-h", `${h}px`);
    else root.style.removeProperty("--hk-dock-h");
    return () => {
      root.style.removeProperty("--hk-dock-h");
    };
  }, [buyRowVisible]);

  const weight =
    product.weightOptions.find((w) => w.sku === selectedSku) ?? product.weightOptions[0];
  const stock = weight?.stock ?? 0;
  const soldOut = stock <= 0;
  const foodOrdersOpen = useFoodOrdersOpen();
  const deliveryRule = usePublicSettings();
  /**
   * Said only when the settings say it. This line read "Free delivery over
   * ₹499" while the rule was ₹999 — a number nothing enforced.
   */
  const deliveryNote = !deliveryRule
    ? undefined
    : deliveryRule.deliveryFee <= 0
      ? "Free delivery"
      : deliveryRule.freeDeliveryThreshold > 0
        ? `Free delivery over ${formatCurrency(deliveryRule.freeDeliveryThreshold)}`
        : undefined;
  /** Food is browsable but not buyable while it is coming soon (`lib/food-launch.ts`). */
  const foodClosed = product.kind === "food" && foodOrdersOpen === false;
  /**
   * The maker is taking a break (2026-12-13). The server sends the date only
   * while it is ahead, so presence is the test — reading the clock here would
   * render differently on the server and in the browser (React #418).
   */
  const backOn = product.vendorBackOn;
  const onBreak = Boolean(backOn);
  const backOnLabel = backOn ? formatDate(backOn, { day: "numeric", month: "short" }) : "";
  const personaliseLimit = product.personalisationMaxChars ?? 200;
  /** Per item, the maker's money (`PlatformSettings.giftWrapFee`); 0 = not offered, unknown = no price yet. */
  const giftWrapFee = deliveryRule?.giftWrapFee;
  const giftOptions = GIFT_OPTIONS.filter((option) => option.key !== "wrap" || giftWrapFee !== 0).map((option) =>
    option.key === "wrap" && giftWrapFee
      ? { ...option, label: `Gift wrap (+${formatCurrency(giftWrapFee)} each)` }
      : option,
  );

  async function handleAdd() {
    if (soldOut || foodClosed || onBreak || adding) return;
    setAdding(true);
    setAddError(null);
    setOtherMaker(null);
    try {
      await addItem(product.id, selectedSku, quantity, words);
      // Written on add, not on every toggle: the hand-off is about *this
      // order*, and somebody who plays with the chips and leaves should not
      // find checkout pre-ticked next time they visit.
      writeGiftIntent(gift);
      setAdded(true);
    } catch (err) {
      if (isOtherMakerError(err)) setOtherMaker(addToCartErrorMessage(err));
      else setAddError(addToCartErrorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  /**
   * Empty the basket and put this in it.
   *
   * Two calls rather than one endpoint: `clear` is the existing, audited
   * path and the add has to be the same one every other surface uses, so
   * the stock and moderation checks still run on the thing being added.
   * If the add then fails, the basket is already empty — which is the
   * state the shopper asked for, and the error says what happened.
   */
  async function handleReplaceBasket() {
    if (adding) return;
    setAdding(true);
    setOtherMaker(null);
    try {
      await clear();
      await addItem(product.id, selectedSku, quantity, words);
      writeGiftIntent(gift);
      setAdded(true);
    } catch (err) {
      setAddError(addToCartErrorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  function selectSize(sku: string, sizeStock: number) {
    setSelectedSku(sku);
    setAdded(false);
    setAddError(null);
    // A quantity chosen for a 20-stock size must not ride over to a
    // 2-stock one and be refused on press.
    setQuantity((q) => Math.max(1, Math.min(q, Math.max(1, sizeStock))));
  }
  /**
   * M46 — three prices, two shown. `salePrice` is what the maker's
   * storefront sale brings it to and is what the checkout actually
   * charges (`resolveCartLine`); `price` is what it is struck through
   * against. `mrp` — the per-product offer — is dropped while a
   * storefront sale runs, because two crossed-out numbers beside one real
   * one reads as a trick.
   */
  const payable = weight ? (weight.salePrice ?? weight.price) : 0;
  const struckPrice = weight?.salePrice !== undefined ? weight.price : weight?.mrp;
  const showStruck = Boolean(weight && struckPrice !== undefined && struckPrice > payable);
  const discountPct =
    product.discountPct ??
    (weight && weight.mrp > weight.price
      ? Math.round(((weight.mrp - weight.price) / weight.mrp) * 100)
      : 0);

  return (
    <div className={styles.panel}>
      {weight && (
        <div className={styles.priceRow}>
          <span className={styles.price}>{formatCurrency(payable)}</span>
          {showStruck && struckPrice !== undefined && (
            <>
              <span className={styles.mrp}>{formatCurrency(struckPrice)}</span>
              <span className={styles.discount}>{discountPct}% off</span>
            </>
          )}
          {/* Legal Metrology: the price shown is the whole price, taxes included. */}
          <span className={styles.taxNote}>Inclusive of all taxes</span>
        </div>
      )}

      <div className={styles.weightLabel}>
        {product.kind === "craft" ? "Size / Option" : "Weight / Size"}
      </div>
      <div className={styles.weightRow}>
        {product.weightOptions.map((option) => (
          <Chip
            key={option.sku}
            // A sold-out size stays pickable so the price can still be
            // read; the label says why the button is greyed.
            label={option.stock > 0 ? option.label : `${option.label} · sold out`}
            selected={option.sku === selectedSku}
            onClick={() => selectSize(option.sku, option.stock)}
          />
        ))}
      </div>

      {foodClosed && <FoodComingSoonBanner />}

      {onBreak && (
        <p className={styles.soldOutNote} role="status">
          {product.kind === "food"
            ? `This kitchen is taking a break and is back on ${backOnLabel}. You can order then.`
            : `This maker is taking a break and is back on ${backOnLabel}. You can order then.`}
        </p>
      )}

      {/* G4: the maker's question, their limit, their fee — said before the button, not after. */}
      {product.isPersonalisable && !onBreak && (
        <div className={styles.giftMessage}>
          <div className={styles.personaliseHead}>
            <label className={styles.giftMessageLabel} htmlFor={personaliseId}>
              {product.personalisationPrompt ?? "Personalise it"}
            </label>
            <span className={styles.giftMessageMeta}>{`${words.length}/${personaliseLimit}`}</span>
          </div>
          <input
            id={personaliseId}
            className={styles.giftMessageInput}
            maxLength={personaliseLimit}
            value={words}
            onChange={(event) => {
              setWords(event.target.value);
              setAdded(false);
            }}
            placeholder="Leave blank to buy it as it is"
          />
          <p className={styles.giftMessageMeta}>
            {product.personalisationFee
              ? `Adds ${formatCurrency(product.personalisationFee)} per item. The maker puts it on exactly as you type it.`
              : "The maker puts it on exactly as you type it."}
          </p>
        </div>
      )}

      <div className={styles.buyRow} ref={buyRowRef}>
        <QuantityStepper
          value={quantity}
          onChange={setQuantity}
          max={soldOut ? 1 : stock}
          disabled={soldOut || foodClosed || onBreak}
          aria-label="Quantity"
        />
        <Button
          variant="primary"
          className={styles.addToCart}
          onClick={handleAdd}
          disabled={soldOut || foodClosed || onBreak || adding}
        >
          {soldOut
            ? "Sold out"
            : onBreak
              ? `Back on ${backOnLabel}`
              : foodClosed
              ? FOOD_BUTTON_LABEL
              : added
                ? (
                    <>
                      <Check size={16} aria-hidden="true" />
                      Added
                    </>
                  )
                : adding
                  ? "Adding…"
                  : "Add to cart"}
        </Button>
        <button
          type="button"
          className={clsx(styles.wishlist, wishlisted && styles.wishlisted)}
          onClick={() => {
            setWishlistError(null);
            // Awaited through a catch: a refused heart used to do nothing
            // and say nothing, which reads as a broken control.
            void toggle(product.id).catch((err: unknown) =>
              setWishlistError(wishlistErrorMessage(err)),
            );
          }}
          aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
          aria-pressed={wishlisted}
        >
          <Heart size={20} strokeWidth={1.6} fill={wishlisted ? "currentColor" : "none"} />
        </button>
      </div>
      {added && !addError && (
        <p className={styles.toast} role="status">
          Added to cart —{" "}
          <button type="button" className={styles.toastLink} onClick={() => router.push("/cart")}>
            view cart
          </button>
        </p>
      )}
      {(addError || wishlistError) && (
        <p className={styles.toastError} role="alert">
          {addError ?? wishlistError}
        </p>
      )}
      {otherMaker && (
        <div className={styles.makerConflict} role="alert">
          <p className={styles.makerConflictText}>{otherMaker}</p>
          <div className={styles.makerConflictActions}>
            <button
              type="button"
              className={styles.makerConflictPrimary}
              onClick={() => void handleReplaceBasket()}
              disabled={adding}
            >
              Empty basket &amp; add this
            </button>
            <button
              type="button"
              className={styles.makerConflictSecondary}
              onClick={() => router.push("/cart")}
            >
              View basket
            </button>
          </div>
        </div>
      )}
      {soldOut && !addError && (
        <p className={styles.soldOutNote} role="status">
          {SOLD_OUT_COPY}
        </p>
      )}

      <div className={styles.decisionBlock}>
        <div className={styles.decisionItem}>
          <Truck size={18} className={clsx(styles.decisionIcon, styles.decisionIconPine)} aria-hidden="true" />
          <div className={styles.decisionContent} style={{ width: "100%" }}>
            <span className={styles.decisionTitle}>
              {pincodeStatus
                ? pincodeStatus.serviced
                  ? `Delivering to ${pincodeStatus.pincode}${pincodeStatus.district ? ` (${pincodeStatus.district})` : ""}`
                  : `Service unavailable to ${pincodeStatus.pincode}`
                : deliveryTitle(product)}
            </span>
            {/* `null` for a gift whose maker answered nothing — a quiet
                line beats an invented one. */}
            {deliverySubtitle(product, deliveryNote) ? (
              <span className={styles.decisionSubtitle}>{deliverySubtitle(product, deliveryNote)}</span>
            ) : null}

            <div className={styles.pincodeWidget}>
              <div className={styles.pincodePrompt}>Check delivery to your pincode:</div>
              <form
                className={styles.pincodeForm}
                onSubmit={(e) => {
                  e.preventDefault();
                  void verifyPincode(pincodeInput);
                }}
              >
                <input
                  type="text"
                  maxLength={6}
                  placeholder="e.g. 160022"
                  value={pincodeInput}
                  onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, ""))}
                  className={styles.pincodeInput}
                  aria-label="Delivery pincode"
                />
                <button
                  type="submit"
                  disabled={!isPincodeShape(pincodeInput) || checkingPincode}
                  className={styles.pincodeButton}
                >
                  {checkingPincode ? "Checking…" : "Check"}
                </button>
              </form>
              {pincodeStatus && (
                <div
                  className={clsx(
                    styles.pincodeFeedback,
                    pincodeStatus.serviced ? styles.pincodeSuccess : styles.pincodeWarning,
                  )}
                  role="status"
                >
                  {pincodeStatus.message}
                </div>
              )}
            </div>
          </div>
        </div>

        {/*
          Four claims used to sit here, on every product page, branching on
          `kind` and reading no data at all (removed 2026-09-14):

            "FSSAI registered home kitchen"
            "Prepared in a hygienic home kitchen with natural ingredients
             and no commercial preservatives"
            "100% handmade by verified artisan"
            "Authentic handcrafted item made in small batches with premium
             materials"

          Two of them assert verifications this platform genuinely tracks
          and this component never saw: `fssaiVerified` and
          `identityVerified` live on `VendorProfile`, are writable only by
          an admin (M16), and the product page does not fetch that record —
          it awaits `getVendorById`, and `Vendor` does not carry them. So
          the page told every buyer a kitchen was FSSAI registered without
          anywhere to look it up, including for kitchens whose licence an
          admin had refused.

          The other two are unrecordable: nothing on this platform stores
          whether a batch was small, a material premium, a kitchen hygienic
          or a recipe free of preservatives. A cook using a preservative
          had this page say they do not.

          **The honest version already exists.** The storefront renders the
          verification signals with their working, met and unmet, off the
          profile that actually holds them — that is the M16 rule, and a
          fabricated copy of it here devalues the real one. What this page
          may say about safety is what the maker themselves stated, which
          is the block directly below.
        */}

        {/*
          No `kind !== "craft"` gate (2026-09-14).

          It used to be the whole condition, which meant a bar of soap
          showed none of this — and soap is the one craft the listing form
          now *requires* an ingredient list from, because it goes on
          somebody's skin. The presence checks were always the real gate: a
          candle with nothing filled in still renders nothing.
        */}
        {(product.ingredients || product.shelfLife || product.storageInstructions || product.servingGuidance || (product.dietary && product.dietary.length > 0) || declaredAllergens.length > 0 || saysNoAllergens) && (
          <div className={styles.decisionItem}>
            <Sparkles size={18} className={styles.decisionIcon} aria-hidden="true" />
            <div className={styles.decisionContent}>
              {product.ingredients && (
                <span className={styles.decisionSubtitle}>
                  <strong>Ingredients:</strong> {product.ingredients}
                </span>
              )}
              {product.servingGuidance && (
                <span className={styles.decisionSubtitle}>
                  <strong>Serving:</strong> {product.servingGuidance}
                </span>
              )}
              {product.shelfLife && (
                <span className={styles.decisionSubtitle}>
                  <strong>Shelf life:</strong> {product.shelfLife}
                  {product.storageInstructions ? ` · ${product.storageInstructions}` : ""}
                </span>
              )}
              {((product.dietary && product.dietary.length > 0) || declaredAllergens.length > 0 || saysNoAllergens) && (
                <div className={styles.allergenRail}>
                  {product.dietary?.map((tag) => {
                    const isWarning = tag.includes("nuts") || tag.includes("egg");
                    return (
                      <span
                        key={tag}
                        className={clsx(
                          styles.allergenChip,
                          isWarning ? styles.allergenChipWarning : styles.allergenChipSafe,
                        )}
                      >
                        {isWarning && <AlertCircle size={11} />}
                        {tag.replace("-", " ")}
                      </span>
                    );
                  })}
                  {declaredAllergens.map((tag) => (
                    <span key={tag} className={clsx(styles.allergenChip, styles.allergenChipWarning)}>
                      <AlertCircle size={11} /> Contains {tag}
                    </span>
                  ))}
                  {saysNoAllergens && (
                    <span className={clsx(styles.allergenChip, styles.allergenChipSafe)}>
                      No common allergens declared
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {product.kind === "craft" && (product.material || product.careInstructions || product.dimensions) && (
          <div className={styles.decisionItem}>
            <Sparkles size={18} className={styles.decisionIcon} aria-hidden="true" />
            <div className={styles.decisionContent}>
              {product.material && (
                <span className={styles.decisionSubtitle}>
                  <strong>Material:</strong> {product.material}
                </span>
              )}
              {product.dimensions && (
                <span className={styles.decisionSubtitle}>
                  <strong>Dimensions:</strong> {product.dimensions}
                </span>
              )}
              {product.careInstructions && (
                <span className={styles.decisionSubtitle}>
                  <strong>Care:</strong> {product.careInstructions}
                </span>
              )}
            </div>
          </div>
        )}
        {isMealPlan && (
          <div className={styles.mealPlanPolicy}>
            <div className={styles.mealPlanTitle}>
              <Sparkles size={16} aria-hidden="true" />
              Flexible Meal Subscription Policy
            </div>
            <ul className={styles.mealPlanList}>
              <li><strong>Pause or skip anytime:</strong> Inform by 8:00 PM the previous evening to skip next day&apos;s meal.</li>
              <li><strong>Dietary customization:</strong> Pure Jain, diabetic-friendly, or low-oil adjustments available on request.</li>
              <li><strong>Fresh daily delivery:</strong> Cooked fresh every morning and evening in sanitized home kitchens.</li>
            </ul>
          </div>
        )}
      </div>

      {/* No "add to a gift hamper" (M18): a hamper is a listing its
          HomeKrafter assembles and prices, not a basket a buyer fills, so
          there is nothing on this page to add anything to. */}

      <div className={styles.giftBlock}>
        <div className={styles.giftLabel}>Make it a gift</div>
        <p className={styles.giftCopy}>
          Pick what you want and it carries through to checkout — a handwritten card, gift
          wrap, or sending it straight to someone else&rsquo;s address.
        </p>
        <div className={styles.giftChips}>
          {giftOptions.map((option) => {
            const on = gift[option.key];
            return (
              <button
                key={option.key}
                type="button"
                className={clsx(styles.giftChip, on && styles.giftChipOn)}
                onClick={() => toggleGift(option.key)}
                aria-pressed={on}
              >
                {on ? (
                  <Check size={13} strokeWidth={2.4} aria-hidden="true" />
                ) : (
                  <option.icon size={14} strokeWidth={1.8} aria-hidden="true" />
                )}
                {option.label}
              </button>
            );
          })}
        </div>

        {/* The card is the one option with something to say. Asking for
            the words here rather than only at checkout is the point of
            the button: it is written while looking at the thing being
            gifted. Optional — an empty card is a blank card, not an
            error. */}
        {gift.messageCard && (
          <div className={styles.giftMessage}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <label className={styles.giftMessageLabel} htmlFor={messageFieldId}>
                What should the card say?
              </label>
              <span className={styles.giftMessageMeta}>
                {(gift.message || "").length}/200
              </span>
            </div>
            <textarea
              id={messageFieldId}
              className={styles.giftMessageInput}
              rows={2}
              maxLength={200}
              value={gift.message}
              onChange={(event) => setGift((c) => ({ ...c, message: event.target.value }))}
              placeholder="Happy Diwali, Amma — from all of us."
            />
            {gift.message && (
              <div className={styles.giftPreview}>
                <span className={styles.giftPreviewLabel}>Handwritten Card Preview</span>
                <p className={styles.giftPreviewText}>&ldquo;{gift.message}&rdquo;</p>
              </div>
            )}
          </div>
        )}

        {hasGiftIntent(gift) && (
          <p className={styles.giftNote} role="status">
            {added
              ? "Saved — checkout will have this ready."
              : "Add to cart and checkout will have this ready."}
          </p>
        )}
      </div>

      {crossSells.length > 0 && (
        <div className={styles.crossSellSection}>
          <h2 className={styles.crossSellTitle}>
            {product.kind === "craft" ? "Pairs well from this maker" : "Pairs well from this kitchen"}
          </h2>
          <div className={styles.crossSellSubtitle}>
            {/* A gift posts anywhere in India; only food has a kitchen and a radius. */}
            {product.kind === "craft"
              ? "Same HomeKrafter · Add it to the same order with no extra delivery fee"
              : "Same kitchen & delivery radius · Ships together with zero extra delivery fee"}
          </div>
          {/* The site's own card (2026-11-22): it was a hand-built copy
              with a ₹199 fallback price, an optimised `next/image` (the
              uploads trap) and an add that swallowed its refusal. The
              section names the maker, so each card skips its own line. */}
          <div className={styles.crossSellGrid}>
            {crossSells.map((item) => (
              <ProductGridCard
                key={item.id}
                product={item}
                makerName=""
                href={`/product/${item.slug}`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Phone-only (≤640 rail, CSS-gated); `aria-hidden` while the real
          controls are on screen so nothing is announced twice. */}
      <div
        ref={stickyRef}
        className={clsx(styles.stickyBar, !buyRowVisible && styles.stickyBarVisible)}
        aria-hidden={buyRowVisible}
      >
        <div className={styles.stickyInfo}>
          <span className={styles.stickyName}>{product.name}</span>
          {weight && <span className={styles.stickyPrice}>{formatCurrency(payable)}</span>}
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={handleAdd}
          disabled={soldOut || foodClosed || onBreak || adding}
          tabIndex={buyRowVisible ? -1 : 0}
        >
          {soldOut
            ? "Sold out"
            : onBreak
              ? `Back on ${backOnLabel}`
              : foodClosed
              ? FOOD_BUTTON_LABEL
              : added
                ? (
                    <>
                      <Check size={15} aria-hidden="true" />
                      Added
                    </>
                  )
                : "Add to cart"}
        </Button>
      </div>
    </div>
  );
}
