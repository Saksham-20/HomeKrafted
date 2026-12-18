/**
 * Checkout — the multi-address split, the gift block, the delivery date,
 * the wallet and Razorpay.
 *
 * A port of `components/checkout/CheckoutClient.tsx`, and the rules that
 * came with it are the whole file:
 *
 * **The server prices the order; nothing here adds a number.** `subtotal`,
 * `shippingFee` and `total` are the cart's own response, computed by
 * `resolveCartLine`, which is what stops a card, a cart and a checkout
 * disagreeing. There is no cashback figure on this screen any more (order
 * cashback was removed 2026-09-19); nothing here promises or prints one.
 *
 * **One `Idempotency-Key` per attempt, minted once — not per press.** A
 * per-press key does nothing for the retry a timeout provokes, which is
 * the M26 rule and the reason an admin once refunded ₹7,246 against a
 * ₹1,499 order. The key is stable for the life of this screen: a refused
 * attempt (a balance that moved) legitimately retries under the same one,
 * and the server does not consume a key whose work threw. It is replaced
 * in exactly one case — when the order it created is called off by
 * "Return items to cart" — because the next Place order is then a new
 * purchase, and replaying the old key would hand back the order that was
 * just cancelled. A genuinely new purchase is otherwise a new mount.
 *
 * **An order that could not be paid is not an empty cart.** `POST /orders`
 * writes the order at `pending-payment` and empties the server cart in the
 * same transaction, so a dismissed payment sheet used to leave this screen
 * showing a basket that no longer existed anywhere but this device's
 * memory, with Place order one press from replaying the same key. Now the
 * cart is re-read and the screen is replaced by the recovery panel
 * (`CompletePayment`): pay that order again, or put its items back in the
 * cart. **A dismissal never cancels anything** — the same event fires
 * after a decline and after a stray tap on the backdrop, so calling the
 * order off there would destroy work somebody only meant to pause.
 *
 * **`submitting` is a ref, not state.** `setPlacing(true)` does not
 * disable the button until React re-renders, so several presses inside one
 * task all pass the check — three taps on the web produced three orders
 * and three wallet debits. The ref flips now; the key above is what holds
 * when the retry comes from somewhere else.
 *
 * **A card tile is offered only once the server says it can collect.**
 * `getPaymentsConfig` fails closed. Opening a payment sheet against an
 * unconfigured key strands a real order at `pending-payment` — so when
 * cards are off, wallet is the only method and an order the balance cannot
 * cover is refused *before* it is created.
 *
 * **Razorpay's success is not proof.** This screen does not call
 * `POST /payments/razorpay/verify`; the webhook flips the order and
 * `GET /orders/:id` is the authority. The screen says "confirming your
 * payment" and polls (`confirmPayment`), and an unconfirmed order is
 * reported as unconfirmed — never as failed, which would invite a second
 * payment for the same basket.
 *
 * **The delivery dates are computed here, after mount.** They roll from
 * tomorrow; the web computed them in a Server Component from a
 * module-scope constant, so a box up for three days offered a picker
 * starting two days in the past. `now` is this device's, which is also the
 * buyer's — the VPS runs `Etc/UTC`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { randomUUID } from "expo-crypto";

import { createAddress } from "@shared/api/addresses";
import { apiErrorMessage } from "@shared/api/errors";
import { createOrder, getOrder, payOrder } from "@shared/api/orders";
import { createRazorpayOrder } from "@shared/api/wallet";
import { cartUpdateErrorMessage } from "@shared/cart/add-error";
import { checkoutModeOf } from "@shared/cart/checkout-mode";
import {
  DESTINATION_OPEN,
  resolveDestination,
  type Destination,
} from "@shared/checkout/destinations";
import { formatCurrency } from "@shared/format";
import { hasGiftIntent } from "@shared/gift/gift-intent-shape";
import { deliveryDateOptions, type DeliveryDateOption } from "@shared/schedule";
import type {
  Address,
  Order,
  OrderGift,
  OrderShipment,
  PaymentMethod,
  ServerCartLine,
} from "@shared/types";

import { useAuth } from "@/auth/AuthContext";
import { useCart } from "@/cart/CartContext";
import {
  AddressForm,
  EMPTY_ADDRESS_FORM,
  isCompleteAddress,
  type AddressFormValues,
} from "@/checkout/AddressForm";
import { DatePicker } from "@/checkout/DatePicker";
import { clearGiftIntent, readGiftIntent } from "@/checkout/gift-intent";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Field } from "@/components/Field";
import { Notice } from "@/components/Notice";
import { Select } from "@/components/Select";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { Checkbox } from "@/components/Checkbox";
import { ChoiceGroup, ChoiceRow } from "@/components/ChoiceRow";
import { ImageSlot } from "@/components/ImageSlot";
import { checkoutLoadingForKind, deriveItemsKind, type CopyKind } from "@shared/kitchen-copy";
import { CompletePayment } from "@/orders/CompletePayment";
import { confirmPayment } from "@/payments/confirm-payment";
import { PaymentsUnavailableError, openRazorpay } from "@/payments/razorpay";
import { reportError } from "@/platform/reporter";
import { useAddresses, usePaymentsConfig, usePublicSettings, useWalletBalance } from "@/query/account";
import { useRefreshAfterPayment } from "@/query/orders";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

/** How many thumbnails the basket card shows before it counts the rest. */
const BASKET_PREVIEW = 4;

export default function CheckoutScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const cart = useCart();
  const addresses = useAddresses(Boolean(user));
  const wallet = useWalletBalance(Boolean(user));
  const payments = usePaymentsConfig();
  const settings = usePublicSettings();
  // What an order we just created does to the Orders tab. Its list is cached
  // for 15s and nothing else here invalidates it: a buyer who has already
  // opened that tab, then checks out and goes back to it, would otherwise see
  // the list as it was before — with no row for the order they were just told
  // is "saved and waiting", and no Pay now on it.
  const refreshOrders = useRefreshAfterPayment();

  // This device's clock, once per mount. Not a module constant: the list
  // rolls from tomorrow, so a value captured at import outlives its own
  // first entry the moment the app is left open overnight.
  const [dates] = useState<DeliveryDateOption[]>(() => deliveryDateOptions());
  const firstDateId = dates[0]?.id ?? "";

  /**
   * What the buyer asked for on the product page, read once as the seed
   * for the four controls below.
   *
   * Seeded rather than applied in an effect: a `setState` in an effect
   * body is a cascading render, and it would also mean the first frame of
   * this screen shows the gift block *unticked* before ticking itself,
   * which reads as the app changing its mind. `readGiftIntent` is a
   * synchronous memory read with no side effect, so a lazy initializer is
   * exactly the right place for it.
   */
  const [intent] = useState(readGiftIntent);
  /**
   * Who it is for — the web's rule, read the same way
   * (`client/lib/checkout/destinations.ts`): `shipTo` is the last pick,
   * `destination` is that pick through the basket's layout and through
   * which destinations are open (ISB only for gifts since 2026-09-20).
   */
  const [shipTo, setShipTo] = useState<Destination>(intent.shipToRecipient ? "gift" : "me");
  const mode = checkoutModeOf(cart.items);
  const cartKind = deriveItemsKind(cart.items);
  const makerNoun = cartKind === "food" ? "kitchen" : cartKind === "craft" ? "maker" : "HomeKrafter";
  const destination = resolveDestination(shipTo, mode);
  const isGift = destination === "gift";
  const isCampus = destination === "isb";
  const [campusPhone, setCampusPhone] = useState("");
  const [giftWrap, setGiftWrap] = useState(intent.wrap);
  const [wantsCard, setWantsCard] = useState(intent.messageCard);
  const [giftMessage, setGiftMessage] = useState(intent.message);
  const [hidePrice, setHidePrice] = useState(false);
  const [recipient, setRecipient] = useState<AddressFormValues>(EMPTY_ADDRESS_FORM);
  const [recipientErrors, setRecipientErrors] = useState(false);
  const [giftDateId, setGiftDateId] = useState("");

  const [showAddAddress, setShowAddAddress] = useState(false);
  const [newAddress, setNewAddress] = useState<AddressFormValues>(EMPTY_ADDRESS_FORM);
  const [newAddressErrors, setNewAddressErrors] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);

  const [dateByAddress, setDateByAddress] = useState<Record<string, string>>({});
  const [preferred, setPreferred] = useState<PaymentMethod>("razorpay");
  const [placing, setPlacing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{
    order: Order;
    confirmed: boolean;
    kind?: CopyKind;
  } | null>(null);
  /**
   * The order this screen created and could not get paid, and why. While it
   * is set the form is not drawn: the basket it would show is already gone
   * from the server.
   */
  const [unpaid, setUnpaid] = useState<{
    order: Order;
    reason: string;
    tone: "info" | "danger";
    kind?: CopyKind;
  } | null>(null);

  const submitting = useRef(false);
  // One key for this attempt. Lazy, so it is minted once per mount rather
  // than on every render — and never per press. Replaced only when the
  // order it created is called off (see the file header).
  const [idempotencyKey, setIdempotencyKey] = useState(() => randomUUID());

  /**
   * And then forgotten, so a gift bought on Tuesday does not pre-tick this
   * screen on Thursday's order for oneself. The effect touches only the
   * store — the seeds above already have the values, so there is nothing
   * to set and no cascading render.
   */
  useEffect(() => {
    if (hasGiftIntent(intent)) clearGiftIntent();
  }, [intent]);

  const addressList = useMemo(() => addresses.data ?? [], [addresses.data]);
  const defaultAddress = addressList.find((a) => a.isDefault) ?? addressList[0];
  /**
   * **A line can hold an address that no longer exists**, and until
   * 2026-09-06 nothing here noticed. `CartItem.addressId` is a stored
   * column and the address book is a separate screen, so the ordinary
   * sequence — put something in the basket, tidy the address book, come
   * back — leaves a line pointing at a deleted row. The assign effect
   * read a non-empty id as "already handled" and the grouping keyed
   * straight off it, so checkout drew a group headed with the literal
   * fallback string "Address", over "Address" again as the summary, and
   * Place order would have posted the dangling id. Found on a simulator
   * by deleting an address between two runs.
   *
   * So an id nobody recognises is treated exactly as an absent one: it
   * falls back to the default and the buyer sees where their order is
   * actually going. This is only meaningful once the addresses have
   * loaded — while the list is empty `defaultAddress` is undefined and
   * both readers below already do nothing.
   */
  const knownAddressIds = useMemo(() => new Set(addressList.map((a) => a.id)), [addressList]);
  const isAssigned = useCallback(
    (addressId: string | null | undefined): addressId is string =>
      Boolean(addressId) && knownAddressIds.has(addressId as string),
    [knownAddressIds],
  );

  /**
   * Every unassigned line ships to the account's default address, which is
   * what makes the split start from a sane place — everything goes to
   * "Home" until it is moved. A refusal is shown here rather than met at
   * Place order.
   */
  useEffect(() => {
    if (!cart.ready || destination !== "me" || !defaultAddress) return;
    let live = true;
    void (async () => {
      for (const item of cart.items) {
        if (isAssigned(item.addressId) || !live) continue;
        try {
          await cart.assignAddress(item.id, defaultAddress.id);
        } catch (cause) {
          if (live) setCartError(cartUpdateErrorMessage(cause));
        }
      }
    })();
    return () => {
      live = false;
    };
    // `cart` is rebuilt on every mutation, so depending on the object
    // would re-run this on its own result. The line list and the target
    // address are what decide whether there is anything to do.
  }, [cart.ready, cart.items, destination, defaultAddress, isAssigned]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Lines grouped by where they ship, which is what the date picker is per. */
  const cartItems = cart.items;
  const groups = useMemo(() => {
    const map = new Map<string, ServerCartLine[]>();
    for (const item of cartItems) {
      const key = isAssigned(item.addressId) ? item.addressId : (defaultAddress?.id ?? "");
      if (!key) continue;
      const bucket = map.get(key);
      if (bucket) bucket.push(item);
      else map.set(key, [item]);
    }
    return map;
  }, [cartItems, defaultAddress, isAssigned]);

  // A campus order is free to deliver whatever the cart's rule says — the
  // server charges 0 for it (`server/src/common/delivery/isb-campus.ts`).
  const shippingFee = isCampus ? 0 : cart.shippingFee;
  // Gift wrap (2026-12-13): ₹ per item, the maker's money, priced by the
  // server into each line it wraps; a line already wrapped in the basket is
  // in `cart.total` already. 0 or unread = not offered here.
  const giftWrapFee = settings.data?.giftWrapFee ?? 0;
  const wrapCharge = giftWrap
    ? giftWrapFee * cart.items.filter((item) => !item.giftWrap).reduce((sum, item) => sum + item.quantity, 0)
    : 0;
  const total = cart.total - cart.shippingFee + shippingFee + wrapCharge;
  const balance = wallet.data?.balance ?? 0;
  const walletSufficient = balance >= total;
  // `false` only once the server has actually said so — still loading must
  // not read as "cards are off" and flip the tiles mid-render.
  const cardPaymentsOff = payments.data?.cardPaymentsEnabled === false;
  const method: PaymentMethod = cardPaymentsOff
    ? "wallet"
    : walletSufficient
      ? preferred
      : "razorpay";
  const cannotPay = cardPaymentsOff && !walletSufficient;

  async function saveAddress() {
    if (!isCompleteAddress(newAddress)) {
      setNewAddressErrors(true);
      return;
    }
    setSavingAddress(true);
    setAddressError(null);
    try {
      await createAddress({
        // Checkout does not ask for a name — that is a field between
        // somebody and the button they came here to press. The address
        // book is where a row gets named. Same as the web.
        label: "New address",
        recipientName: newAddress.recipientName,
        phone: newAddress.phone,
        line1: newAddress.line1,
        line2: newAddress.line2 || undefined,
        city: newAddress.city,
        state: newAddress.state,
        pincode: newAddress.pincode,
      });
      // Refetched rather than appended: the server assigns the id and
      // decides whether this is the book's first — and therefore default —
      // address, and the default is what every unassigned line ships to.
      // Appending a row with a guessed `isDefault` would put the split on
      // the wrong footing on the one screen where that costs money.
      await addresses.refetch();
      setNewAddress(EMPTY_ADDRESS_FORM);
      setNewAddressErrors(false);
      setShowAddAddress(false);
    } catch (cause) {
      // The server refuses a malformed phone or pincode. Without this the
      // address simply never appeared, with no reason given, on the screen
      // where somebody is trying to pay.
      setAddressError(apiErrorMessage(cause, "We could not save this address. Check the details."));
    } finally {
      setSavingAddress(false);
    }
  }

  /**
   * Hand the screen to the recovery panel. `POST /orders` emptied the server
   * cart in the same transaction that created this order, so this device's
   * copy is re-read too — otherwise `CartBar` keeps counting lines that now
   * live on the order.
   */
  function holdUnpaid(order: Order, reason: string, tone: "info" | "danger") {
    setUnpaid({ order, reason, tone, kind: cartKind });
    void cart.refresh();
    refreshOrders();
  }

  /** The order it belonged to is gone; the next Place order is a new purchase. */
  function rotateIdempotencyKey() {
    setIdempotencyKey(randomUUID());
  }

  /** A payment made from the recovery panel took the order past `pending-payment`. */
  function finishRecovered(order: Order) {
    const recoveredKind = unpaid?.kind ?? deriveItemsKind(order.items);
    setUnpaid(null);
    setPlaced({ order, confirmed: true, kind: recoveredKind });
    // Not `cart.clear()`: the server cart was emptied when the order was
    // created and this only needs to be re-read. `clear` would also wipe
    // anything put in the basket on another device since.
    void cart.refresh();
    void wallet.refetch();
  }

  /**
   * The recovery panel says the order moved. `fresh` is the order as it
   * last read; a stale refusal has none, so it is read here. `undefined`
   * (a failed read) and `pending-payment` both change nothing — the panel
   * keeps what it says, and a failed read is never an answer.
   */
  async function recoveryUpdated(fresh?: Order) {
    const latest = fresh ?? (unpaid ? await getOrder(unpaid.order.id) : undefined);
    if (!latest || latest.status === "pending-payment") return;
    if (latest.status === "cancelled") {
      // Called off somewhere else. There is no order left to pay and the
      // key is spent; what is left is whatever the cart holds.
      rotateIdempotencyKey();
      setUnpaid(null);
      void cart.refresh();
      return;
    }
    finishRecovered(latest);
  }

  async function place() {
    // A ref, not state — see the file header.
    if (submitting.current) return;
    if (cart.items.length === 0) return;
    // Checked here and not only on the button's `disabled`. A disabled
    // prop is a rendering decision; this is the one that must hold, and
    // creating an order there is no way to collect strands it at
    // `pending-payment` for somebody to chase.
    if (cannotPay) return;

    setFormError(null);

    if (isGift && !isCompleteAddress(recipient)) {
      setRecipientErrors(true);
      setFormError("Fill in the recipient's full address before placing the order.");
      return;
    }

    submitting.current = true;
    setPlacing(true);
    // Outside the try so the catch can tell "the order was never created"
    // from "it exists and could not be paid" — the two need different
    // sentences, and only one of them has an order somebody can still act on.
    let created: Order | undefined;

    try {
      /**
       * The gift recipient needs a real, owned `Address` row before
       * `POST /orders`: the server requires `gift.recipientAddressId` to
       * be one of the caller's own saved addresses.
       */
      const giftAddressId = isGift
        ? (
            await createAddress({
              label: `Gift — ${recipient.recipientName}`,
              recipientName: recipient.recipientName,
              phone: recipient.phone,
              line1: recipient.line1,
              line2: recipient.line2 || undefined,
              city: recipient.city,
              state: recipient.state,
              pincode: recipient.pincode,
            })
          ).id
        : undefined;

      const shipments: OrderShipment[] = isCampus
        ? // The server writes the campus address and ignores every other one.
          []
        : isGift
          ? [
              {
                addressId: giftAddressId ?? "",
                deliveryDate: dates.find((d) => d.id === (giftDateId || firstDateId))?.isoDate,
              },
            ]
          : Array.from(groups.keys()).map((addressId) => ({
              addressId,
              deliveryDate: dates.find((d) => d.id === (dateByAddress[addressId] ?? firstDateId))
                ?.isoDate,
            }));

      /**
       * Sent whenever there is something to record. `recipientAddressId`
       * is what makes the parcel go somewhere else and is the only field
       * the server treats as the shipping switch — absent, this is a gift
       * note on an ordinary order, which is the commonest kind of gift.
       */
      const trimmed = wantsCard ? giftMessage.trim() : "";
      const gift: OrderGift | undefined = isGift
        ? {
            isGift: true,
            recipientName: recipient.recipientName,
            recipientAddressId: giftAddressId ?? "",
            hidePrice,
            message: trimmed || undefined,
          }
        : trimmed
          ? { isGift: true, hidePrice: false, message: trimmed }
          : undefined;

      created = await createOrder({
        // The real endpoint derives every line from the caller's own
        // server-side cart and ignores this — server-authoritative
        // pricing. It is in the type because mock mode needs it, and mock
        // mode does not exist here.
        lines: [],
        defaultAddressId: isCampus ? undefined : isGift ? giftAddressId : defaultAddress?.id,
        shipments,
        gift,
        paymentMethod: method,
        // Display-only in the type; the server computes what the wallet
        // covers from `paymentMethod` itself.
        walletApplied: method === "wallet" ? total : 0,
        idempotencyKey,
        deliveryMode: isCampus ? "isb-campus" : undefined,
        campusPhone: isCampus ? campusPhone.trim() || undefined : undefined,
        giftWrap: (giftWrap && giftWrapFee > 0) || undefined,
      });

      let outcome: { order: Order; confirmed: boolean };

      if (method === "wallet") {
        // Keyed per order rather than per press, for the same reason as
        // the checkout key above.
        const paid = await payOrder(created.id, `order-pay-${created.id}`);
        outcome = { order: paid, confirmed: true };
      } else {
        const rzp = await createRazorpayOrder({
          purpose: "order",
          orderId: created.id,
        });
        let result;
        try {
          result = await openRazorpay(rzp, `Order #${created.orderNumber}`, {
            name: user?.name,
            email: user?.email ?? undefined,
            phone: user?.phone ?? undefined,
          });
        } catch (cause) {
          // Caught here rather than in the outer catch, because `created`
          // is in scope here and the order **exists**. The outer message
          // would say nothing was charged, which is true, and imply
          // nothing was created, which is not — and an order somebody does
          // not know they have is an order nobody pays for.
          if (!(cause instanceof PaymentsUnavailableError)) throw cause;
          reportError(cause, { where: "checkout.payments" });
          holdUnpaid(
            created,
            `Card payments are not set up here yet. Order #${created.orderNumber} is saved and unpaid — nothing has been charged. Put its items back in your cart, or pay for it from your orders once cards are set up.`,
            "info",
          );
          return;
        }
        if (!result.completed) {
          // Not "cancelled" — the sheet closes the same way for a
          // dismissal, a declined card and a timeout, and telling somebody
          // they cancelled a payment their bank refused blames the wrong
          // party. The order exists and is theirs to finish — or to hand
          // back, by their own press and never by ours.
          reportError(new Error(result.reason), { where: "checkout.razorpay" });
          holdUnpaid(
            created,
            `Payment was not completed. Order #${created.orderNumber} is saved and waiting — finish paying for it now, or put its items back in your cart.`,
            "info",
          );
          return;
        }
        // The SDK said yes; the webhook is what makes it true here.
        const confirmation = await confirmPayment(created);
        outcome = {
          order: confirmation.order,
          confirmed: confirmation.confirmed,
        };
      }

      setPlaced({ ...outcome, kind: cartKind });
      refreshOrders();
      // The order exists and is paid; a failed cart clear must not take
      // the confirmation down with it. `GET /cart` is the source of truth,
      // so a cart that did not clear corrects itself on the next read.
      await cart.clear().catch(() => undefined);
      // The balance moved.
      void wallet.refetch();
    } catch (cause) {
      if (created) {
        // The order exists and nothing paid it: `POST /orders/:id/pay` (a
        // wallet the balance no longer covers) or `POST /payments/razorpay/
        // order`. "We could not place this order. Nothing was charged." was
        // the sentence here, and it was wrong on the first half — the
        // server had placed it, emptied the cart, and was holding the
        // stock. The recovery panel is where that order can be paid or
        // handed back.
        const lead = apiErrorMessage(cause, "That payment did not go through.");
        holdUnpaid(
          created,
          `${/[.!?]$/.test(lead) ? lead : `${lead}.`} Order #${created.orderNumber} is saved and waiting.`,
          "danger",
        );
      } else {
        // Everything that can fail before the order exists: the recipient
        // address and `POST /orders` itself.
        setFormError(apiErrorMessage(cause, "We could not place this order. Nothing was charged."));
      }
    } finally {
      submitting.current = false;
      setPlacing(false);
    }
  }

  if (placed) return <Confirmation order={placed.order} confirmed={placed.confirmed} kind={placed.kind} />;

  if (unpaid) {
    return (
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}
      >
        {/*
          Two explicit moves, and neither is taken for the buyer. Pay goes
          at *this order* by its own method — it does not go back through
          `createOrder`, so it cannot replay a stale key and cannot place a
          second order. Return puts the lines back and calls it off.

          The heading and the reason ride in as `lead` and are drawn by
          `CompletePayment`, not here: they are true only while the order is
          still to pay for, and once a return has cancelled it or a payment
          is being confirmed, "finish paying for it now" over a card saying
          otherwise is a money screen contradicting itself.
        */}
        <CompletePayment
          lead={{ reason: unpaid.reason, tone: unpaid.tone }}
          order={unpaid.order}
          kind={unpaid.kind}
          onUpdated={(fresh) => void recoveryUpdated(fresh)}
          onReturned={rotateIdempotencyKey}
          // Where "done" goes depends on how much came back (the form, or
          // the cart screen when nothing did), so the report's button does
          // not name a place.
          finishLabel="Continue"
          onFinished={(result) => {
            setUnpaid(null);
            // Nothing came back, so the form would be an empty cart with a
            // sentence about paying just now. The cart screen says it
            // properly.
            if (result.restored.length === 0) router.replace("/cart");
          }}
        />
      </ScrollView>
    );
  }

  if (!user) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="Sign in to check out"
          body="Your cart, your addresses and your wallet live with your account."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (!cart.ready || addresses.isPending) {
    return (
      <View style={styles.screen}>
        {/* Tier two, not atmosphere: this wait is the person's own cart
            and address book arriving, and "Warming up the tawa" over
            somebody's saved addresses reads as a screen that does not
            know what it is doing. The atmospheric line belongs to the
            place-order wait below, which is where the product's character
            actually is. */}
        <Skeleton surface="checkout" own="your cart and addresses">
          <SkeletonBlock height={120} />
          <SkeletonBlock height={180} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  if (addresses.isError) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void addresses.refetch()}>
          {"We could not load your address book. That is on us, not your connection."}
        </Notice>
      </View>
    );
  }

  // A failed read is not an empty cart. After a return-to-cart this is the
  // realistic way in: the server has the restored items, the re-read that
  // should have shown them dropped, and `refresh` keeps the stale (empty) copy
  // and sets this flag rather than throwing — so without this branch the next
  // screen says "Your cart is empty" over a basket that is full.
  if (cart.loadFailed && cart.items.length === 0) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void cart.refresh()}>
          {"We could not load your cart. That is on us, not your connection."}
        </Notice>
      </View>
    );
  }

  if (cart.items.length === 0) {
    return (
      <View style={styles.screen}>
        <EmptyState
          title="Your cart is empty"
          // You do not arrive at an empty checkout by browsing. The
          // realistic way to see this is the app being killed mid-payment,
          // and nothing else on the screen would say whether money moved.
          body="Paid just now? If the app closed during a payment you can land here — check your orders before trying again."
          action={{
            label: "Your orders",
            onPress: () => router.push("/(tabs)/orders"),
          }}
        />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}
    >
      <Text variant="h1">Checkout</Text>

      {/*
        What is being paid for, before anything is asked about it. The
        screen used to open on three unticked gift checkboxes — an
        optional embellishment occupying the first screenful, above both
        the address and the money — so the first question a buyer met at
        checkout was one most of them do not have.
      */}
      <Card style={styles.section}>
        <Eyebrow>Your basket</Eyebrow>
        <View style={styles.basket}>
          {cart.items.slice(0, BASKET_PREVIEW).map((item) => (
            <ImageSlot
              key={item.id}
              src={item.imageSrc}
              /* The list below names every line; four thumbnails
                 announcing themselves would read the basket out twice. */
              alt=""
              label={item.name}
              width={56}
              ratio={1}
            />
          ))}
          {cart.items.length > BASKET_PREVIEW ? (
            <Text variant="small" color="muted">
              {`+${cart.items.length - BASKET_PREVIEW} more`}
            </Text>
          ) : null}
        </View>
        {cart.items.map((item) => (
          <View key={item.id} style={styles.basketLine}>
            <Text variant="small" color="ink2" numberOfLines={1} style={styles.basketName}>
              {`${item.quantity} × ${item.name}`}
            </Text>
            <Text variant="small">{formatCurrency(item.lineTotal)}</Text>
          </View>
        ))}
        <View style={styles.basketTotal}>
          <Text variant="cardTitle">Total</Text>
          <Text variant="cardTitle">{formatCurrency(total)}</Text>
        </View>
      </Card>

      {mode === "gift" ? (
        <Card style={styles.section}>
          <Eyebrow>{"Who it's for"}</Eyebrow>
          <ChoiceGroup label="Who it's for">
            {DESTINATION_CHOICES.map(({ id, title }) => (
              <ChoiceRow
                key={id}
                title={title}
                hint={DESTINATION_OPEN[id] ? undefined : "Coming soon"}
                selected={destination === id}
                disabled={!DESTINATION_OPEN[id]}
                onPress={() => setShipTo(id)}
              />
            ))}
          </ChoiceGroup>
          {isCampus ? (
            <>
              <Text variant="small" color="ink2">
                {
                  "We bring it onto campus ourselves. No delivery charge, and no courier in between. We'll message you the exact pickup spot once the maker has packed it."
                }
              </Text>
              <Field
                label="Phone for the handover (optional)"
                value={campusPhone}
                onChangeText={setCampusPhone}
                keyboardType="phone-pad"
                maxLength={20}
                example={user?.phone ?? "We'll use the number on your account"}
              />
            </>
          ) : null}
        </Card>
      ) : null}

      {destination === "me" ? (
        <Card style={styles.section}>
          <Eyebrow>Where it goes</Eyebrow>
          {cartError ? <Notice tone="danger">{cartError}</Notice> : null}
          {addressList.length === 0 ? (
            <Text variant="small" color="muted">
              {`Add an address below — the ${makerNoun} needs somewhere to send this.`}
            </Text>
          ) : null}

          {Array.from(groups.entries()).map(([addressId, lines]) => {
            const address = addressList.find((a) => a.id === addressId);
            return (
              <View key={addressId} style={styles.group}>
                <Text variant="cardTitle">{address?.label ?? "Address"}</Text>
                <Text variant="small" color="muted">
                  {addressSummary(address)}
                </Text>
                {/*
                  Which lines go to which address — a question that only
                  exists with more than one. With a single address the
                  answer is "all of them", and printing the basket again
                  underneath the basket card is the same list twice.
                */}
                {addressList.length > 1
                  ? lines.map((line) => (
                      <View key={line.id} style={styles.line}>
                        <Text variant="small" numberOfLines={2}>
                          {`${line.name} × ${line.quantity}`}
                        </Text>
                        <Select
                          label={`Ship ${line.name} to`}
                          value={addressId}
                          options={addressList.map((a) => ({
                            value: a.id,
                            label: a.label,
                          }))}
                          onChange={(next) => {
                            setCartError(null);
                            void cart
                              .assignAddress(line.id, next)
                              .catch((cause: unknown) =>
                                setCartError(cartUpdateErrorMessage(cause)),
                              );
                          }}
                        />
                      </View>
                    ))
                  : null}
                <DatePicker
                  label="Delivery date"
                  options={dates}
                  value={dateByAddress[addressId] ?? firstDateId}
                  onChange={(id) =>
                    setDateByAddress((current) => ({
                      ...current,
                      [addressId]: id,
                    }))
                  }
                />
              </View>
            );
          })}

          {showAddAddress ? (
            <View style={styles.group}>
              <AddressForm
                values={newAddress}
                onChange={setNewAddress}
                showErrors={newAddressErrors}
              />
              {addressError ? <Notice tone="danger">{addressError}</Notice> : null}
              <View style={styles.row}>
                <Button variant="primary" onPress={() => void saveAddress()} busy={savingAddress}>
                  Save address
                </Button>
                <Button variant="secondary" onPress={() => setShowAddAddress(false)}>
                  Cancel
                </Button>
              </View>
            </View>
          ) : (
            <Button variant="secondary" onPress={() => setShowAddAddress(true)}>
              Add a new address
            </Button>
          )}
        </Card>
      ) : null}

      <Card style={styles.section}>
        <Eyebrow>Make it a gift</Eyebrow>
        {mode === "food" ? (
          <Checkbox
            label="Ship it to someone else"
            hint="Sends the whole order to a recipient's address instead of yours."
            value={isGift}
            onChange={(val) => setShipTo(val ? "gift" : "me")}
          />
        ) : null}
        {/* Gift options on every destination, as on the web since 2026-11-29. */}
        <View style={styles.giftBody}>
          {isGift ? (
            <>
              <AddressForm
                values={recipient}
                onChange={setRecipient}
                showErrors={recipientErrors}
              />
              <Checkbox
                label="Hide prices on their copy"
                value={hidePrice}
                onChange={setHidePrice}
              />
              <DatePicker
                label="Delivery date"
                options={dates}
                value={giftDateId || firstDateId}
                onChange={setGiftDateId}
              />
            </>
          ) : null}
          {giftWrapFee > 0 ? (
            <Checkbox
              label="Gift wrap this order"
              hint={`Every item is wrapped — ${formatCurrency(giftWrapFee)} per item.`}
              value={giftWrap}
              onChange={setGiftWrap}
            />
          ) : null}
          <Checkbox
            label="Include a handwritten message card"
            hint="The maker writes it out by hand."
            value={wantsCard}
            onChange={setWantsCard}
          />
          {wantsCard ? (
            <Field
              label="Message card"
              value={giftMessage}
              onChangeText={setGiftMessage}
              multiline
              numberOfLines={3}
              example="Happy birthday, Meera! Love, Asha"
              help="The maker writes it out by hand, word for word — sign it so they know who it's from."
            />
          ) : null}
        </View>
      </Card>

      <Card style={styles.section}>
        <Eyebrow>Payment</Eyebrow>
        {/*
          A radio group, not two switches. Two switches can express
          both-on and both-off, neither of which is a way to pay, so the
          screen had to keep them in step behind the scenes — and a screen
          reader announced them as two unrelated settings.
        */}
        <ChoiceGroup label="How you are paying">
          <PaymentTile
            title="Wallet"
            hint={
              walletSufficient
                ? `Balance ${formatCurrency(balance)}`
                : `Balance ${formatCurrency(balance)} — not enough for this order`
            }
            selected={method === "wallet"}
            disabled={!walletSufficient}
            onPress={() => setPreferred("wallet")}
          />
          <PaymentTile
            title="Card / UPI"
            hint={
              cardPaymentsOff
                ? "Not available yet — online payments are still being set up."
                : "Razorpay — cards, UPI and net banking."
            }
            selected={method === "razorpay"}
            disabled={cardPaymentsOff}
            onPress={() => setPreferred("razorpay")}
          />
        </ChoiceGroup>
      </Card>

      <Card style={styles.section}>
        <Eyebrow>Summary</Eyebrow>
        <SummaryLine label="Subtotal" value={formatCurrency(cart.subtotal)} />
        <SummaryLine
          label="Delivery"
          value={shippingFee === 0 ? "Free" : formatCurrency(shippingFee)}
        />
        {wrapCharge > 0 ? <SummaryLine label="Gift wrap" value={formatCurrency(wrapCharge)} /> : null}
        {/* No "Free over ₹X" hint — see the cart screen: the threshold is a
            server setting the app has no read of. */}
        <SummaryLine label="Total" value={formatCurrency(total)} strong />

        {cannotPay ? (
          <Notice tone="danger">
            {`Your balance is ${formatCurrency(balance)} and this order comes to ${formatCurrency(total)}. Card and UPI payments are not available yet, so this order cannot be paid for right now.`}
          </Notice>
        ) : null}
        {formError ? <Notice tone="danger">{formError}</Notice> : null}

        <Button
          variant="primary"
          onPress={() => void place()}
          busy={placing}
          disabled={cannotPay || (destination === "me" && !defaultAddress)}
        >
          Place order
        </Button>
        {placing ? (
          <Text variant="small" color="muted" accessibilityLiveRegion="polite">
            {/* The button label stays literal; this line is where the
                atmosphere goes. */}
            {checkoutLoadingForKind(cartKind)}
          </Text>
        ) : null}
      </Card>
    </ScrollView>
  );
}

/** Left to right, as on the web (`components/checkout/CheckoutClient.tsx`). */
const DESTINATION_CHOICES: readonly { id: Destination; title: string }[] = [
  { id: "me", title: "Deliver to me" },
  { id: "gift", title: "Send as a gift" },
  { id: "isb", title: "Deliver to ISB" },
];

function addressSummary(address: Address | undefined): string {
  if (!address) return "Address";
  return [address.recipientName, address.line1, address.city].filter(Boolean).join(" · ");
}

function SummaryLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.summaryLine}>
      <Text variant={strong ? "cardTitle" : "body"} color={strong ? "ink" : "muted"}>
        {label}
      </Text>
      <Text variant={strong ? "cardTitle" : "body"}>{value}</Text>
    </View>
  );
}

function PaymentTile({
  title,
  hint,
  selected,
  disabled,
  onPress,
}: {
  title: string;
  hint: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <ChoiceRow
      title={title}
      hint={hint}
      selected={selected}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

/**
 * The order exists. What this screen owes now is the number somebody
 * quotes when they ring up, and the truth about whether it is paid.
 *
 * `confirmed: false` is **not** a failure — the webhook may simply not
 * have landed inside the poll. Saying "payment failed" there invites a
 * second payment for the same basket.
 */
function Confirmation({
  order,
  confirmed,
  kind,
}: {
  order: Order;
  confirmed: boolean;
  kind?: CopyKind;
}) {
  const resolvedKind = kind ?? deriveItemsKind(order.items);
  const who =
    resolvedKind === "food"
      ? "kitchen"
      : resolvedKind === "craft"
        ? "maker"
        : "HomeKrafter";
  return (
    <View style={styles.screen}>
      <View style={styles.content}>
        <Eyebrow>{`Order #${order.orderNumber}`}</Eyebrow>
        <Text variant="h1">{confirmed ? "That is on its way" : "Order placed"}</Text>
        <Text variant="body" color="muted">
          {confirmed
            ? `The ${who} has it. You will hear from us as it moves.`
            : "We are still confirming your payment with the bank. Your order is saved either way — it will show as paid in your orders shortly."}
        </Text>
        <SummaryLine label="Total" value={formatCurrency(order.total)} strong />
        <Button variant="primary" onPress={() => router.replace("/(tabs)/orders")}>
          Track this order
        </Button>
        <Button
          variant="secondary"
          onPress={() =>
            router.replace(
              resolvedKind === "craft"
                ? "/(tabs)/gifts"
                : resolvedKind === "food"
                  ? "/(tabs)/food"
                  : "/(tabs)",
            )
          }
        >
          {resolvedKind === "craft"
            ? "Browse more gifts"
            : resolvedKind === "food"
              ? "Browse more food"
              : "Keep browsing"}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  section: { gap: space.s3 },
  giftBody: { gap: space.s3 },
  group: { gap: space.s3 },
  line: { gap: space.s2 },
  row: { flexDirection: "row", gap: space.s2 },
  basket: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  basketLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: space.s3,
  },
  basketName: { flexShrink: 1, flexGrow: 1 },
  basketTotal: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.s2,
    marginTop: space.s1,
  },
  summaryLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  gap: { marginTop: space.s3 },
});
