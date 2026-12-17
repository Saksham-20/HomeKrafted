"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import {
  BarChart3,
  CalendarClock,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  UserRound,
  UtensilsCrossed,
  Wallet,
  X,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth/AuthContext";
import { showsFoodTools } from "@/lib/types";
import { FOCUSABLE, trapTab } from "@/lib/focus-trap";
import styles from "./SellerShell.module.css";

interface SellerNavItem {
  label: string;
  href: string;
  icon: typeof LayoutGrid;
  /**
   * Which group heading this sits under (2026-09-04). The nav was ten
   * flat rows in the order the modules happened to be built, so
   * "Storefront" sat next to "Profile" with nothing saying which one held
   * a kitchen's story, and "Menu" — the snack menu that is ordered on
   * WhatsApp, not the product catalogue — sat next to "Listings" reading
   * like a synonym for it. Grouping is what lets a label be short and
   * still be unambiguous.
   */
  group: SellerNavGroup;
  /** The phone dock's label, where the full one will not fit under an icon. */
  short?: string;
  /** A food-only module: hidden for a maker who sells no food (`showsFoodTools`). */
  food?: true;
}

/**
 * The four questions a HomeKrafter opens the portal to answer, in the
 * order they matter: how am I doing, what am I selling, what does my shop
 * look like, what have I been paid.
 */
type SellerNavGroup = "Overview" | "What you sell" | "Your shop" | "Money";

const NAV_GROUPS: SellerNavGroup[] = ["Overview", "What you sell", "Your shop", "Money"];

/**
 * The one HomeKrafter nav. Every module's route works for every
 * HomeKrafter, but the `food` modules are only *listed* for one who sells
 * food (2026-12-18, owner) — a gift-only maker was lost among a Snacks
 * menu and Meal plans they would never use.
 *
 * This replaced the three per-type nav sets M10a/M10b shipped
 * (`MAKER_NAV`/`LAUNDRY_NAV`/`SNACK_NAV`, each hiding the other types'
 * modules). A HomeKrafter is one account that can make, launder and cook,
 * so the portal now presents one combined surface rather than three
 * mutually exclusive ones. Each module screen still resolves its own data
 * from the caller's JWT-scoped seller id, so a HomeKrafter with nothing in
 * a given module simply sees that module's empty state.
 */
const HOMEKRAFTER_NAV: SellerNavItem[] = [
  { label: "Today", href: "/seller", icon: LayoutGrid, group: "Overview" },
  // M16 (H6). Sits right after the dashboard: the dashboard answers
  // "what is happening today", this answers "what is selling, and when".
  { label: "Sales & trends", href: "/seller/analytics", icon: BarChart3, group: "Overview" },
  // "Products", not "Listings": a listing is our word for the row, and
  // the thing a home cook has is a product. `/seller/listings` keeps its
  // URL — it is bookmarked, and a rename is not worth a redirect.
  { label: "Products", href: "/seller/listings", icon: Package, group: "What you sell" },
  // The snack menu is ordered over WhatsApp, never checked out on the
  // site (`lib/channel.ts`), and beside "Products" the bare word "Menu"
  // read as a second name for the same screen.
  { label: "Snacks menu", href: "/seller/menu", icon: UtensilsCrossed, group: "What you sell", food: true },
  // M20. Sits with the other catalogue screens rather than under Orders:
  // a plan is something a kitchen offers, and the meals it owes hang off
  // it. Every HomeKrafter gets it, like every other module here — a plan
  // is no longer tied to being a meal, so "do you cook?" is not a
  // question this nav needs to answer.
  { label: "Meal plans", href: "/seller/meal-plans", icon: CalendarClock, group: "What you sell", food: true },
  { label: "Orders", href: "/seller/orders", icon: ShoppingBag, group: "Overview" },
  // Pickups removed in M19 with the rest of laundry. The ROUTE still
  // resolves on purpose: `POST /laundry/bookings` is now gone (410), so no
  // new bookings arrive, but anyone with one already in flight must still
  // be able to fulfil it. `SellerDashboardClient` shows a link to it when
  // they have outstanding pickups.
  // "Shop page", because that is what it edits — the name, photo, banner
  // and blurb a shopper sees at the top of the storefront.
  { label: "Shop page", href: "/seller/storefront", icon: Store, group: "Your shop" },
  // M16. Separate from the shop page on purpose: that one is the four
  // catalogue fields on every product card; this one is the story,
  // hours, policies and licence a buyer reads before trusting a kitchen —
  // so it is labelled by what it holds, not by the word "profile", which
  // most people read as their own account.
  { label: "About you", href: "/seller/profile", icon: UserRound, group: "Your shop" },
  { label: "Reviews", href: "/seller/reviews", icon: Star, group: "Your shop" },
  // 2026-12-13 — "Bring a maker": their invite link (`SellerInviteClient`).
  { label: "Invite a maker", href: "/seller/invite", icon: UserPlus, group: "Your shop" },
  { label: "Earnings & payouts", href: "/seller/payouts", icon: Wallet, group: "Money", short: "Earnings" },
  // 2026-12-13 — the walkthrough of every portal change (`lib/seller-whats-new.ts`).
  { label: "What's new", href: "/seller/whats-new", icon: Sparkles, group: "Overview" },
];

/**
 * The phone dock (2026-12-04): the four screens a HomeKrafter opens the
 * portal for most, under the thumb, plus "More" for the rest. It replaced
 * the horizontal strip, which showed about two of ten items at 390px and
 * hid "Switch to shopping" entirely below 560px.
 */
const DOCK: SellerNavItem[] = ["/seller", "/seller/orders", "/seller/listings", "/seller/payouts"].map(
  (href) => HOMEKRAFTER_NAV.find((item) => item.href === href)!,
);

/** The sheet behind "More": everything the dock does not already show, so it fits one screen. */
const SHEET_NAV = HOMEKRAFTER_NAV.filter((item) => !DOCK.includes(item));

/**
 * Seller portal shell (M10a) — `app/seller/(dashboard)/layout.tsx` wraps
 * every shelled seller route in this. Deliberately its own chrome, not a
 * reskin of the consumer `Header`/`Footer` (`ConsumerChrome` hides those
 * on `/seller/*` entirely, see `components/layout/ConsumerChrome.tsx`):
 * a pine-deep topbar (seller identity, "view site", sign out) over a nav
 * that's a sticky left sidebar on desktop. At 780px and below (2026-12-04)
 * the sidebar gives way to a bottom dock — Today, Orders, Products,
 * Earnings, More — and "More" opens a sheet with every page plus "Switch
 * to shopping" and "Sign out", which the topbar drops on a phone.
 *
 * Gates on `useAuth()` client-side as a defensive fallback —
 * `middleware.ts` is the primary gate (redirects a non-seller request to
 * `/login?role=seller` before this ever renders) — this only covers the
 * brief window before `ready` flips true post-hydration, or a role that
 * changed in another tab.
 *
 * **Dual-mode toggle (M8.5)**: the topbar's former "View site" link is
 * now "Switch to shopping" — it flips `useAuth().sellerMode` to
 * `"shopping"` (persisted, survives reload — see `AuthContext`'s file
 * header) *before* navigating home, so the consumer chrome that renders
 * at `/` already reflects the new mode rather than the toggle looking
 * like a no-op for one render. There's a matching "Switch to selling"
 * pill in `HeaderClient`/`MobileDrawer` for the reverse direction — both
 * read/write the same one `role === "seller"` session, no re-login.
 */
export function SellerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // Any route change closes the sheet — a link in it, or back/forward.
  const [sheetPath, setSheetPath] = useState(pathname);
  if (sheetPath !== pathname) {
    setSheetPath(pathname);
    setMoreOpen(false);
  }
  const {
    ready,
    isSignedIn,
    role,
    user,
    seller,
    sellerResolving,
    sellerLoadFailed,
    retrySellerRecord,
    switchToShopping,
    switchToSelling,
    signOut,
  } = useAuth();

  // Keep the persisted `sellerMode` honest for anyone who lands on a
  // `/seller/*` page directly (bookmark, back/forward, a link elsewhere)
  // rather than via the shopping-side toggle — see `HeaderClient`'s
  // matching effect for the reverse direction.
  useEffect(() => {
    if (ready && isSignedIn && role === "seller") switchToSelling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, isSignedIn, role]);

  // The dialog contract (lib/focus-trap.ts): focus in, Tab trapped, Escape
  // closes, focus back to "More" — and the page behind does not scroll.
  useEffect(() => {
    if (!moreOpen) return;
    const sheet = sheetRef.current;
    const opener = moreButtonRef.current;
    sheet?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
      else trapTab(sheet, event);
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, [moreOpen]);

  /*
   * Three states, not two.
   *
   * This used to gate on `!seller`, and `seller` arrives from
   * AuthContext's `GET /seller/me` — so for the whole of that round trip
   * a HomeKrafter who had just signed in correctly was shown **"Sign in
   * as a HomeKrafter"**, and then the dashboard. ~50ms locally, a full
   * RTT plus server time in production, and it is the first thing they
   * see after typing their password. It also reads as a rejection, which
   * is the one thing it definitely was not.
   *
   * `sellerResolving` separates "the answer has not arrived" from "the
   * answer was no". Only the second is a gate. The first renders the real
   * chrome and the children immediately — the children gate their own
   * fetches (`sellerDataReady`), so they are safe to mount early, and in
   * real mode they can start fetching before `/seller/me` even lands.
   */
  /*
   * Four states now, not three (M39).
   *
   * `sellerResolving` split "hasn't answered" from "answered no". What it
   * could not express is **"could not ask"** — and that is the state a
   * real HomeKrafter was in. `/seller/me` 403s for the whole of an
   * admin-issued temporary password (M32), `getMySeller` swallowed it,
   * and the shell read the resulting `undefined` as an answered no. So
   * the person who had just typed the right password was told to sign in
   * as a HomeKrafter, and the button under it returned them to the login
   * screen that had just sent them here.
   *
   * A failure gets a retry, never a rejection. The rejection is reserved
   * for a question that was actually answered.
   */
  if (ready && sellerLoadFailed) {
    return (
      <section className={clsx("container", styles.gatePage)}>
        <div className={styles.gateCard}>
          <span className={styles.eyebrow}>HomeKrafter portal</span>
          <h1 className={styles.gateTitle}>We couldn&rsquo;t load your kitchen</h1>
          <p className={styles.gateCopy}>
            Your account is fine &mdash; we just couldn&rsquo;t reach your shop&rsquo;s record
            just now. Try again in a moment.
          </p>
          <Button variant="primary" onClick={retrySellerRecord}>
            Try again
          </Button>
        </div>
      </section>
    );
  }

  if (ready && !sellerResolving && (!isSignedIn || role !== "seller" || !seller)) {
    return (
      <section className={clsx("container", styles.gatePage)}>
        <div className={styles.gateCard}>
          <span className={styles.eyebrow}>HomeKrafter portal</span>
          <h1 className={styles.gateTitle}>Sign in as a HomeKrafter</h1>
          <p className={styles.gateCopy}>
            You need a HomeKrafter account to view this page.
          </p>
          <Button variant="primary" onClick={() => router.push("/login?role=seller")}>
            Go to HomeKrafter sign-in
          </Button>
        </div>
      </section>
    );
  }

  const kitchenName = seller?.displayName ?? user?.name ?? "HomeKrafter";
  const isActive = (href: string) =>
    href === "/seller" ? pathname === "/seller" : pathname.startsWith(href);
  // "More" is lit when the page you are on lives in the sheet.
  const moreActive = !DOCK.some((item) => isActive(item.href));
  const currentItem = HOMEKRAFTER_NAV.find((item) => isActive(item.href));

  function handleSignOut() {
    signOut();
    router.push("/");
  }

  function handleSwitchToShopping() {
    switchToShopping();
    router.push("/");
  }

  // The grouped list, drawn twice: the desktop sidebar (every page) and the
  // phone's "More" sheet (the pages the dock lacks). Only one is displayed.
  // Food modules wait for the record: listing them and then pulling them
  // away would flash a Snacks menu at every gift maker on sign-in.
  const foodTools = seller ? showsFoodTools(seller.specialties) : false;
  const navGroups = (allItems: SellerNavItem[], onNavigate?: () => void) => {
    const items = allItems.filter((item) => !item.food || foodTools);
    return NAV_GROUPS.filter((group) => items.some((item) => item.group === group)).map((group) => (
      <div key={group} className={styles.navGroup}>
        {/* A heading for the rows under it. `aria-hidden` — the group is
            announced through the nav's own structure. */}
        <span className={styles.navGroupLabel} aria-hidden="true">
          {group}
        </span>
        {items.filter((item) => item.group === group).map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              // `prefetch={false}` (M31): every entry is on screen the
              // instant the portal mounts, and prefetching all of them put
              // ~75 requests in front of the dashboard's own fetch on every
              // sign-in. Hover still prefetches, which covers the real click.
              prefetch={false}
              onClick={onNavigate}
              className={clsx(styles.navItem, active && styles.navItemActive)}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    ));
  };

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={clsx("container", styles.topbarRow)}>
          <Link href="/seller" className={styles.logo}>
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed vector lockup. */}
            <img src="/images/site/logo.svg" alt="Homekrafted" className={styles.logoMark} />
            <span className={styles.portalTag}>HomeKrafter</span>
          </Link>
          <div className={styles.topbarActions}>
            {/* A skeleton, not `user?.name`, while the kitchen is still
                resolving. The account holder's name is available and
                *correct*, but it is a different string from the display
                name that replaces it a moment later ("Anjali" →
                "Anjali's Kitchen"), so using it swaps one real name for
                another in the topbar and reads as a glitch. Never another
                kitchen's name, and never "undefined" — M17. */}
            {sellerResolving ? (
              <span className={styles.sellerNameSkeleton} aria-hidden="true" />
            ) : (
              <span className={styles.sellerName}>{kitchenName}</span>
            )}
            {/* Desktop only: on a phone both live in the "More" sheet. */}
            <button type="button" onClick={handleSwitchToShopping} className={styles.viewSiteLink}>
              Switch to shopping
            </button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSignOut}
              className={styles.signOutButton}
            >
              <LogOut size={14} strokeWidth={1.8} aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <div className={clsx("container", styles.body)}>
        <nav className={styles.sidebar} aria-label="HomeKrafter">
          {navGroups(HOMEKRAFTER_NAV)}
        </nav>
        <div className={styles.content}>{children}</div>
      </div>

      {/* Phones (≤780px): the dock and its sheet. Hidden above that. */}
      <nav className={styles.dock} aria-label="HomeKrafter shortcuts">
        {DOCK.map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className={clsx(styles.dockItem, active && styles.dockItemActive)}
              aria-current={active ? "page" : undefined}
            >
              <span className={styles.dockIcon}>
                <Icon size={21} strokeWidth={active ? 2 : 1.7} aria-hidden="true" />
              </span>
              {item.short ?? item.label}
            </Link>
          );
        })}
        <button
          ref={moreButtonRef}
          type="button"
          className={clsx(styles.dockItem, moreActive && styles.dockItemActive)}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          aria-controls="seller-more-sheet"
          aria-label={moreActive && currentItem ? `More, you are on ${currentItem.label}` : "More"}
          onClick={() => setMoreOpen(true)}
        >
          <span className={styles.dockIcon}>
            <Menu size={21} strokeWidth={moreActive ? 2 : 1.7} aria-hidden="true" />
          </span>
          More
        </button>
      </nav>

      <div
        className={clsx(styles.sheetScrim, moreOpen && styles.sheetOpen)}
        onClick={() => setMoreOpen(false)}
        aria-hidden="true"
      />
      <div
        ref={sheetRef}
        id="seller-more-sheet"
        className={clsx(styles.sheet, moreOpen && styles.sheetOpen)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="seller-more-title"
        aria-hidden={!moreOpen}
      >
        <div className={styles.sheetHeader}>
          <div className={styles.sheetHeading}>
            <h2 id="seller-more-title" className={styles.sheetTitle}>
              {kitchenName}
            </h2>
            <p className={styles.sheetSub}>HomeKrafter portal</p>
          </div>
          <button
            type="button"
            className={styles.sheetClose}
            onClick={() => setMoreOpen(false)}
            aria-label="Close"
          >
            <X size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        <nav className={styles.sheetNav} aria-label="More HomeKrafter pages">
          {navGroups(SHEET_NAV, () => setMoreOpen(false))}
        </nav>
        <div className={styles.sheetActions}>
          <button
            type="button"
            className={styles.sheetAction}
            onClick={() => {
              setMoreOpen(false);
              handleSwitchToShopping();
            }}
          >
            <Store size={18} strokeWidth={1.7} aria-hidden="true" />
            Switch to shopping
          </button>
          <button type="button" className={styles.sheetAction} onClick={handleSignOut}>
            <LogOut size={18} strokeWidth={1.7} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
