/**
 * The wishlist, and the fourth instance of one defect.
 *
 * `CartContext.addItem` was `void promise.then(...)` with no `catch`
 * until 2026-09-03; the other three cart mutations until 2026-09-06; and
 * `WishlistContext.toggle`/`remove` until the same day. The heart never
 * lied — it flips off the response — but a refused press did nothing and
 * said nothing, which reads as a broken control rather than a refusal.
 */
import { useEffect } from "react";
import { act, create } from "react-test-renderer";

import type { Wishlist } from "@shared/types";

// Above the `jest.mock` calls: babel hoists them over the imports, so
// lexical order here is readability and `import/first` is right.
import { setReporter } from "@/platform/reporter";
import { WishlistProvider, useWishlist, type WishlistValue } from "@/wishlist/WishlistContext";

const mockApi = {
  get: jest.fn<Promise<Wishlist>, []>(),
  add: jest.fn<Promise<Wishlist>, [string]>(),
  remove: jest.fn<Promise<Wishlist>, [string]>(),
};
jest.mock("@shared/api/wishlist", () => ({
  getServerWishlist: () => mockApi.get(),
  addWishlistItem: (id: string) => mockApi.add(id),
  removeWishlistItem: (id: string) => mockApi.remove(id),
}));

const mockAuth = { user: undefined as { id: string } | undefined };
jest.mock("@/auth/AuthContext", () => ({ useAuth: () => mockAuth }));

function wishlistOf(...productIds: string[]): Wishlist {
  return {
    id: "w1",
    userId: "u1",
    items: productIds.map((productId) => ({ productId, addedAt: "2026-09-06" })),
  } as Wishlist;
}

let wishlist: WishlistValue;

function Probe() {
  const value = useWishlist();
  useEffect(() => {
    wishlist = value;
  });
  return null;
}

async function mount() {
  await act(async () => {
    create(
      <WishlistProvider>
        <Probe />
      </WishlistProvider>,
    );
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.user = { id: "u1" };
  mockApi.get.mockResolvedValue(wishlistOf());
});

test("a signed-out visitor has an empty wishlist and no failed read", async () => {
  // Saving is a write, and auth is asked for at the point of a write.
  // "No wishlist" must not read as "we could not load it".
  mockAuth.user = undefined;
  await mount();
  expect(mockApi.get).not.toHaveBeenCalled();
  expect(wishlist.ready).toBe(true);
  expect(wishlist.loadFailed).toBe(false);
  expect(wishlist.count).toBe(0);
});

test("a failed read settles, and is kept apart from an empty list", async () => {
  // The web's version set `ready` only inside the `then`, so a rejected
  // read left `/account/wishlist` on its loading state for ever. Fixing
  // that without `loadFailed` would trade a hang for "0 saved items" over
  // a wishlist with things in it.
  const reported: unknown[] = [];
  setReporter((err) => void reported.push(err));
  mockApi.get.mockRejectedValue(Object.assign(new Error("boom"), { status: 500 }));

  await mount();

  expect(wishlist.ready).toBe(true);
  expect(wishlist.loadFailed).toBe(true);
  expect(reported).toHaveLength(1);
});

test("toggle adds what is absent and removes what is there", async () => {
  mockApi.get.mockResolvedValue(wishlistOf("pr1"));
  mockApi.add.mockResolvedValue(wishlistOf("pr1", "pr2"));
  mockApi.remove.mockResolvedValue(wishlistOf());
  await mount();

  await act(async () => wishlist.toggle("pr2"));
  expect(mockApi.add).toHaveBeenCalledWith("pr2");
  expect(wishlist.productIds).toEqual(["pr1", "pr2"]);

  await act(async () => wishlist.toggle("pr1"));
  expect(mockApi.remove).toHaveBeenCalledWith("pr1");
  expect(wishlist.count).toBe(0);
});

test("a refusal rejects at the caller — it is never swallowed", async () => {
  // The whole defect: a refused press that does nothing and says nothing.
  mockApi.add.mockRejectedValue(Object.assign(new Error("no"), { status: 401 }));
  await mount();

  await expect(wishlist.toggle("pr9")).rejects.toMatchObject({ status: 401 });
  // And the list is unchanged, so nothing on screen claims it worked.
  expect(wishlist.count).toBe(0);
});

test("the list comes off the response — nothing merges locally", async () => {
  // A local merge is how a client's idea of a list drifts from the
  // server's, and the drift is invisible until the two disagree in front
  // of somebody.
  mockApi.get.mockResolvedValue(wishlistOf("pr1"));
  // The server dropped a delisted listing while adding the new one.
  mockApi.add.mockResolvedValue(wishlistOf("pr2"));
  await mount();

  await act(async () => wishlist.toggle("pr2"));
  expect(wishlist.productIds).toEqual(["pr2"]);
});

test("a successful mutation clears a previous failed read", async () => {
  // Otherwise a screen keeps showing "we could not load this" over a list
  // it has just successfully changed.
  setReporter(() => undefined);
  mockApi.get.mockRejectedValue(new Error("boom"));
  await mount();
  expect(wishlist.loadFailed).toBe(true);

  mockApi.add.mockResolvedValue(wishlistOf("pr1"));
  await act(async () => wishlist.toggle("pr1"));
  expect(wishlist.loadFailed).toBe(false);
});
