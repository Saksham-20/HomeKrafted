/**
 * The app's gift-intent store.
 *
 * The web's reads `window.sessionStorage` and catches its own TypeError,
 * which on Hermes means every read answers empty and every write vanishes
 * — silently, from a module whose comments promise the opposite. That one
 * is refused by Metro. This is what replaces it, and these are the
 * properties the refusal is only honest if it has.
 */
import { EMPTY_GIFT_INTENT, type GiftIntent } from "@shared/gift/gift-intent-shape";

import { clearGiftIntent, readGiftIntent, writeGiftIntent } from "@/checkout/gift-intent";

const ASKED: GiftIntent = {
  wrap: true,
  messageCard: true,
  shipToRecipient: false,
  message: "Happy Diwali",
};

beforeEach(() => clearGiftIntent());

test("a write is readable — which is the whole thing the web's does not do on a device", () => {
  writeGiftIntent(ASKED);
  expect(readGiftIntent()).toEqual(ASKED);
});

test("nothing asked for reads as nothing asked for", () => {
  expect(readGiftIntent()).toEqual(EMPTY_GIFT_INTENT);
});

test("checkout consuming it clears it", () => {
  // Or a gift bought on Tuesday pre-ticks Thursday's order for oneself.
  writeGiftIntent(ASKED);
  clearGiftIntent();
  expect(readGiftIntent()).toEqual(EMPTY_GIFT_INTENT);
});

test("an empty intent is not stored, so no stale key is left behind", () => {
  writeGiftIntent(ASKED);
  writeGiftIntent(EMPTY_GIFT_INTENT);
  expect(readGiftIntent()).toEqual(EMPTY_GIFT_INTENT);
});

test("a message with no other flag is still worth keeping — somebody typed it", () => {
  writeGiftIntent({ ...EMPTY_GIFT_INTENT, message: "for Ma" });
  expect(readGiftIntent().message).toBe("for Ma");
});

test("what is stored is parsed, so one rule decides what a valid intent is", () => {
  // Both packages coerce through the same shared parse; a wrong type must
  // never be carried onto an order, where `wrap` is an instruction a
  // maker reads.
  writeGiftIntent({ wrap: 1, messageCard: 0, shipToRecipient: "y", message: 42 } as never);
  expect(readGiftIntent()).toEqual({
    wrap: true,
    messageCard: false,
    shipToRecipient: true,
    message: "",
  });
});

test("a read cannot be mutated into the store", () => {
  // A caller editing what it read must not change what the next screen
  // picks up — and `EMPTY_GIFT_INTENT` is a module constant, so handing
  // that one out live would poison every future "no gift asked for".
  writeGiftIntent(ASKED);
  readGiftIntent().message = "tampered";
  expect(readGiftIntent().message).toBe("Happy Diwali");

  clearGiftIntent();
  readGiftIntent().wrap = true;
  expect(readGiftIntent()).toEqual(EMPTY_GIFT_INTENT);
});
