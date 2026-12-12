/**
 * The account surfaces that are not orders, the wallet or the address
 * book: wishlist, following, reviews, notification preferences, referrals
 * and meal subscriptions.
 *
 * **Nothing here is persisted.** None of these roots appears in
 * `PERSISTED_ROOTS`, so every one of them is memory-only — a wishlist is
 * a list of things somebody wants, a review carries their name, a
 * subscription is what they eat and when they are home. AsyncStorage on
 * Android is a plaintext file; the allowlist is public catalogue only.
 *
 * **Every read here is owner-scoped, so `enabled` gates on the session.**
 * Firing them signed-out spends a request to be told 401, and the 401
 * handler in `platform/http` would try to refresh a session that does not
 * exist.
 *
 * **A refusal is never retried** — that is `query/client.ts`'s policy and
 * it matters most here, where "not yours" and "sign in" are the common
 * answers.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getNotificationPreferences,
  getNotifications,
  setNotificationRead,
  updateNotificationPreference,
} from "@shared/api/notifications";
import { getMySubscriptions, cancelMealSubscription, pauseMealSubscription, resumeMealSubscription } from "@shared/api/meals";
import { getLoyaltyAccount, getReferralCode, getReferrals } from "@shared/api/referrals";
import { getMyReviews, getPendingReviews } from "@shared/api/reviews";
import { getFollowedVendors, unfollowVendor } from "@shared/api/vendors";
import { getServerWishlist } from "@shared/api/wishlist";
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationPreference,
} from "@shared/types";

export function useWishlist(enabled = true) {
  return useQuery({
    queryKey: ["wishlist"],
    queryFn: getServerWishlist,
    enabled,
    staleTime: 30_000,
  });
}

export function useFollowedVendors(enabled = true) {
  return useQuery({
    queryKey: ["following"],
    queryFn: getFollowedVendors,
    enabled,
    staleTime: 60_000,
  });
}

/**
 * Unfollow, with the list re-read from the server rather than filtered
 * locally.
 *
 * The web filtered optimistically and restored the row on failure with
 * nothing said, so a refused unfollow looked like a control that undid
 * itself. Here the mutation rejects and the screen shows why.
 */
export function useUnfollowVendor() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (slug: string) => unfollowVendor(slug),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["following"] });
      // A storefront's own follow state is now stale too.
      void client.invalidateQueries({ queryKey: ["vendors"] });
    },
  });
}

/**
 * Reviews written, and orders still owed one.
 *
 * Two independent reads on one screen, so they are two queries rather
 * than one `Promise.all` — the web used `all`, which threw away the half
 * that answered. Two queries give each half its own error and its own
 * retry, which is the same fix with less code.
 */
export function useMyReviews(enabled = true) {
  return useQuery({
    queryKey: ["reviews", "mine"],
    queryFn: getMyReviews,
    enabled,
    staleTime: 60_000,
  });
}

export function usePendingReviews(enabled = true) {
  return useQuery({
    queryKey: ["reviews", "pending"],
    queryFn: getPendingReviews,
    enabled,
    staleTime: 60_000,
  });
}

export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: ["notifications", "inbox"],
    queryFn: getNotifications,
    enabled,
    staleTime: 30_000,
  });
}

export function useNotificationPreferences(enabled = true) {
  return useQuery({
    queryKey: ["notifications", "preferences"],
    queryFn: getNotificationPreferences,
    enabled,
    staleTime: 5 * 60_000,
  });
}

/**
 * One channel of one category.
 *
 * **The switch is not moved until the server agrees.** The web flipped it
 * optimistically and put it back on failure; on a screen whose entire job
 * is "what may we send you", a switch showing something the server never
 * accepted is the UI stating the opposite of the truth. A phone loses its
 * connection often enough that the optimistic version is wrong regularly,
 * not rarely — so this one waits, and the row shows it is saving.
 */
export function useUpdateNotificationPreference() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      category,
      channel,
      value,
    }: {
      category: NotificationCategory;
      channel: NotificationChannel;
      value: boolean;
    }) => updateNotificationPreference(category, { [channel]: value }),
    onSuccess: (updated) => {
      if (!updated) return;
      client.setQueryData<NotificationPreference[]>(["notifications", "preferences"], (current) =>
        current?.map((pref) => (pref.category === updated.category ? updated : pref)),
      );
    },
  });
}

/** Marking one message read. Lower stakes than a preference, so this one is optimistic. */
export function useSetNotificationRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, read }: { id: string; read: boolean }) => setNotificationRead(id, read),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ["notifications", "inbox"] });
    },
  });
}

export function useReferralCode(enabled = true) {
  return useQuery({
    queryKey: ["referrals", "code"],
    queryFn: getReferralCode,
    enabled,
    staleTime: 10 * 60_000,
  });
}

export function useReferrals(enabled = true) {
  return useQuery({
    queryKey: ["referrals", "list"],
    queryFn: getReferrals,
    enabled,
    staleTime: 60_000,
  });
}

export function useLoyaltyAccount(enabled = true) {
  return useQuery({
    queryKey: ["referrals", "loyalty"],
    queryFn: getLoyaltyAccount,
    enabled,
    staleTime: 60_000,
  });
}

/*
  The tier ladder, the reward rate and the "how this works" steps are not
  queries at all — they are static copy, imported straight from
  `@shared/referrals/loyalty-copy`. Wrapping them in `useQuery` would
  spend a render cycle and a cache entry pretending a constant is a
  fetch. They used to live in `lib/data/`, which the app stubs out; the
  split on 2026-09-06 is what makes the direct import possible.
*/

export function useMealSubscriptions(enabled = true) {
  return useQuery({
    queryKey: ["subscriptions"],
    queryFn: getMySubscriptions,
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Pause, resume, cancel.
 *
 * **Cancel moves no money** (M19) and the screen says so before the
 * button — an inline two-step, never an `Alert.alert`, which on a phone
 * blocks the JS thread as well as reading as an OS decision rather than
 * ours.
 */
export function useSubscriptionAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "pause" | "resume" | "cancel" }) =>
      action === "pause"
        ? pauseMealSubscription(id)
        : action === "resume"
          ? resumeMealSubscription(id)
          : cancelMealSubscription(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["subscriptions"] });
      // Cancelling does not refund, but pausing and resuming shift the
      // cycle, and the wallet screen shows the debits behind it.
      void client.invalidateQueries({ queryKey: ["wallet"] });
    },
  });
}
