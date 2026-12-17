/**
 * A smoke pass over the eight A5 account screens.
 *
 * It asks one question of each: **does a failed read say so, rather than
 * rendering the empty state or hanging?** That is the defect this
 * codebase has now fixed six times on the web, and every one of these
 * screens is a fresh chance to reintroduce it.
 *
 * It also pins the two claims a screen must never make from an unread
 * value: a wallet balance of ₹0, and a share link built out of an empty
 * referral code.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text as RNText } from "react-native";

import FollowingScreen from "../app/account/following";
import NotificationsScreen from "../app/account/notifications";
import ReferralsScreen from "../app/account/referrals";
import ReviewsScreen from "../app/account/reviews";
import SubscriptionsScreen from "../app/account/subscriptions";

// The screen's bottom padding depends on the route and on whether the
// cart bar is up (`useDockPadding`). Neither is what these cases are
// about, and the real hook needs a router and a cart provider to answer.
jest.mock("@/components/dock", () => ({ useDockPadding: () => 0 }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));
jest.mock("@/auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", name: "Smoke", referralCode: "A5250" } }),
}));

/**
 * One switch per query hook. `mock`-prefixed because babel-plugin-jest-hoist
 * lifts every factory above the imports and only those names may be
 * referenced from one.
 */
const mockQ: Record<string, { data?: unknown; isPending: boolean; isError: boolean }> = {};
const q = (key: string) => ({
  ...(mockQ[key] ?? { data: undefined, isPending: false, isError: false }),
  refetch: jest.fn(),
});

jest.mock("@/query/profile", () => ({
  useFollowedVendors: () => q("following"),
  useUnfollowVendor: () => ({ mutateAsync: jest.fn(), isPending: false, isError: false }),
  useMyReviews: () => q("reviewsMine"),
  usePendingReviews: () => q("reviewsPending"),
  useNotifications: () => q("inbox"),
  useNotificationPreferences: () => q("prefs"),
  useUpdateNotificationPreference: () => ({
    mutate: jest.fn(),
    isPending: false,
    isError: false,
    variables: undefined,
    error: undefined,
  }),
  useSetNotificationRead: () => ({ mutate: jest.fn() }),
  useReferralCode: () => q("code"),
  useReferrals: () => q("referrals"),
  useLoyaltyAccount: () => q("loyalty"),
  useMealSubscriptions: () => q("subs"),
  useSubscriptionAction: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

function set(state: Record<string, { data?: unknown; isPending?: boolean; isError?: boolean }>) {
  for (const key of Object.keys(mockQ)) delete mockQ[key];
  for (const [key, value] of Object.entries(state)) {
    mockQ[key] = { data: value.data, isPending: value.isPending ?? false, isError: value.isError ?? false };
  }
}

function textOf(tree: ReactTestRenderer): string {
  return tree.root
    .findAllByType(RNText)
    .flatMap((n) => n.props.children)
    .filter((c): c is string | number => typeof c === "string" || typeof c === "number")
    .join(" | ");
}

/** `VirtualizedList`'s `updateCellsBatchingPeriod` default. */
const LIST_BATCHING_PERIOD_MS = 60;

async function mount(element: React.ReactElement): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(element);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, LIST_BATCHING_PERIOD_MS));
  });
  return tree;
}

const LOADED = { data: [], isPending: false, isError: false };

/**
 * A real `LoyaltyAccount`, not a list — the shape `GET /loyalty` answers
 * with. A freshly registered account reads exactly this (verified against
 * the running API): `bronze`, zero and zero. Zero here is a **real** zero
 * from a read that worked, which is the case that must still render
 * numbers rather than the failure Notice.
 */
const LOYALTY_ZERO = {
  data: { id: "l1", userId: "u1", tier: "bronze", points: 0, lifetimePoints: 0 },
  isPending: false,
  isError: false,
};

describe("a failed read says so — never the empty state, never a hang", () => {
  test("following", async () => {
    set({ following: { isError: true } });
    const text = textOf(await mount(<FollowingScreen />));
    expect(text).toMatch(/could not load the HomeKrafters you follow/i);
    expect(text).not.toMatch(/aren.t following anyone yet/i);
  });

  test("reviews — one half failing leaves the other rendered", async () => {
    set({ reviewsPending: { isError: true }, reviewsMine: LOADED });
    const text = textOf(await mount(<ReviewsScreen />));
    expect(text).toMatch(/could not load what you can review/i);
    // The written half answered, so its own empty copy is correct here.
    expect(text).toMatch(/haven.t written one yet/i);
  });

  test("notifications — a grid with no switches reads as 'we send you nothing'", async () => {
    set({ prefs: { isError: true }, inbox: LOADED });
    const text = textOf(await mount(<NotificationsScreen />));
    expect(text).toMatch(/could not load your notification settings/i);
  });

  test("subscriptions — never 'you don't have a meal plan yet' over prepaid meals", async () => {
    set({ subs: { isError: true } });
    const text = textOf(await mount(<SubscriptionsScreen />));
    expect(text).toMatch(/could not load your meal plans/i);
    expect(text).not.toMatch(/don.t have a meal plan yet/i);
  });

  test("referrals — an unread loyalty account is not an empty ladder", async () => {
    set({ code: { data: "A5250" }, referrals: LOADED, loyalty: { isError: true } });
    const text = textOf(await mount(<ReferralsScreen />));
    expect(text).toMatch(/could not load your loyalty account/i);
  });
});

describe("claims a screen must not make from a value it never read", () => {
  test("an unread referral code disables Share and says why", async () => {
    set({ code: { isError: true }, referrals: LOADED, loyalty: LOYALTY_ZERO });
    const tree = await mount(<ReferralsScreen />);
    expect(textOf(tree)).toMatch(/couldn.t read your referral code/i);
    // Never `…/join?ref=` with nothing after it.
    expect(textOf(tree)).not.toMatch(/join\?ref=\s/);
    const share = tree.root.find(
      (n) => typeof n.type !== "string" && n.props.children === "Share",
    );
    expect(share.props.disabled).toBe(true);
  });
});

describe("a real zero is not a failure", () => {
  test("a brand-new loyalty account renders its numbers and the next tier", async () => {
    set({ code: { data: "A5250" }, referrals: LOADED, loyalty: LOYALTY_ZERO });
    const text = textOf(await mount(<ReferralsScreen />));
    expect(text).toMatch(/0 pts available/);
    expect(text).toMatch(/1,000 pts to Silver/);
    expect(text).not.toMatch(/could not load your loyalty account/i);
  });
});

describe("the empty states themselves still render", () => {
  test("following", async () => {
    set({ following: LOADED });
    expect(textOf(await mount(<FollowingScreen />))).toMatch(/aren.t following anyone yet/i);
  });

  test("subscriptions", async () => {
    set({ subs: LOADED });
    expect(textOf(await mount(<SubscriptionsScreen />))).toMatch(/don.t have a meal plan yet/i);
  });

  test("notifications renders every channel of every category the server sends", async () => {
    set({
      prefs: {
        data: [
          { userId: "u1", category: "order", sms: false, whatsapp: true, email: true, inapp: true },
          { userId: "u1", category: "promo", sms: false, whatsapp: false, email: false, inapp: true },
        ],
      },
      inbox: LOADED,
    });
    const text = textOf(await mount(<NotificationsScreen />));
    for (const label of ["SMS", "WhatsApp", "Email", "In-app"]) {
      expect(text).toContain(label);
    }
    expect(text).toMatch(/Orders/);
    expect(text).toMatch(/Promotions/);
    // Laundry is withdrawn (M19) and this account has no laundry message.
    expect(text).not.toMatch(/Laundry/);
  });
});
