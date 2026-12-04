"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import { Heart, Menu, ShieldCheck, ShoppingCart, Store, User, Wallet } from "lucide-react";
import { SearchForm } from "@/components/search/SearchForm";
import { SEASON } from "@/lib/season";
import { DeliveryLine } from "./DeliveryLine";
import { formatCurrency } from "@/lib/format";
import type { NavLink } from "@/lib/data";
import { useAuth } from "@/lib/auth/AuthContext";
import { useCart } from "@/lib/cart/CartContext";
import { useWallet } from "@/lib/wallet/WalletContext";
import { useWishlist } from "@/lib/wishlist/WishlistContext";
import { MobileDrawer } from "./MobileDrawer";
import { FoodComingSoonTag } from "@/components/food/FoodComingSoonBanner";
import { SoonTag } from "@/components/ui/SoonTag";
import styles from "./Header.module.css";

/** One row of a tab's dropdown panel (M56). */
export interface NavMenuLink {
  href: string;
  label: string;
  /** Not open yet — drawn with a "Soon" tag (2026-11-29). */
  soon?: boolean;
}

export interface HeaderClientProps {
  /** The desktop tab strip — the client's menu with its `soon` items folded under "Coming soon" (2026-11-29). */
  navItems: NavLink[];
  /** The phone drawer's list: every item, in the client's order, `soon` ones tagged. */
  drawerItems: NavLink[];
  /** The non-catalogue ways in; drawer-only up here, since the desktop row has no width for them. See `secondaryNav` in `lib/data/site.ts`. */
  secondaryItems: NavLink[];
  /** Dropdown rows per tab, keyed by the tab's href — built server-side in `Header.tsx` from the live category/occasion tables. */
  navMenus?: Record<string, NavMenuLink[]>;
}

/**
 * Interactive header shell. Fed pre-fetched mock data by the server
 * component in `Header.tsx` (data fetching stays server-side; only the
 * hamburger/drawer open state needs to be a client component). The cart
 * badge count (M3), wallet chip balance (M6), and wishlist badge count
 * (M7a) come straight from `useCart()`/`useWallet()`/`useWishlist()` —
 * real client state, not server-fetched props — so they update instantly
 * anywhere `addItem`/`pay`/`topUp`/`toggle` etc. is called, on this page
 * or after navigating. Until `useWallet()` finishes its post-mount
 * hydration, the chip shows "…" rather than a misleading ₹0 (see
 * `WalletContext`'s `ready` flag).
 *
 * **Seller dual-mode (M8.5)**: this header only ever renders on consumer
 * routes (`ConsumerChrome` swaps to `SellerShell` on `/seller/*`), so any
 * render of it with `role === "seller"` means that seller is currently in
 * shopping mode. The `sellerModePill` keeps `sellerMode` in sync (in case
 * they arrived via a direct link/back-forward rather than the toggle
 * itself) and offers the reverse switch back to their dashboard — see
 * `SellerShell`'s matching "Switch to shopping" for the other direction.
 */
export function HeaderClient({ navItems, drawerItems, secondaryItems, navMenus }: HeaderClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  /**
   * The landing page's header is a different object (owner, 2026-08-27,
   * M52): no search field, no wallet chip — only the profile icons,
   * floating over the hero — and the tabs are centred. It is
   * `position: fixed` and transparent at the top, so the hero can be one
   * full screen with nothing above it. The logo shows from first paint
   * (owner, 2026-11-21); `data-revealed` turns the bar solid once the
   * hero's marker has scrolled under it; see Header.module.css. Every other
   * route keeps the ordinary row: logo, tabs, search, wallet, icons,
   * static. `usePathname` is known on the server, so the two renders
   * agree.
   */
  const onLanding = pathname === "/";
  const [revealed, setRevealed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tucked, setTucked] = useState(false);

  useEffect(() => {
    if (!onLanding) return;
    // Watch the hero's own wordmark (`#hk-hero-brand`, HeroTable); the bar
    // turns solid and takes the logo over once it has scrolled past the
    // bar's 64px band. The campaign banner is the fallback target.
    const target = document.getElementById("hk-hero-brand") || document.getElementById("hk-hero-section");
    if (target && "IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        ([entry]) => {
          // When hero is intersecting, revealed = false (navbar logo hidden)
          // When hero leaves viewport at the top, revealed = true (navbar logo appears)
          setRevealed(!entry.isIntersecting);
        },
        { rootMargin: "-64px 0px 0px 0px", threshold: 0 },
      );
      observer.observe(target);
      return () => observer.disconnect();
    }
    // Fallback if IntersectionObserver is unavailable
    const onScroll = () => {
      const hero = document.getElementById("hk-hero-brand") || document.getElementById("hk-hero-section");
      if (!hero) {
        setRevealed(window.scrollY > 400);
        return;
      }
      const rect = hero.getBoundingClientRect();
      setRevealed(rect.bottom <= 64);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [onLanding]);
  /*
   * Phones, home page (2026-12-04): the sticky bar and its delivery line
   * were ~96px of every screen. It tucks away while you scroll down and
   * comes back the moment you scroll up — the browser's own toolbar
   * manners. 8px of hysteresis so a resting thumb's jitter does not flap
   * it; never tucked near the top.
   */
  useEffect(() => {
    if (!onLanding) return;
    const phone = window.matchMedia("(max-width: 900px)");
    let lastY = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        if (Math.abs(y - lastY) < 8) return;
        setTucked(phone.matches && y > lastY && y > 160);
        lastY = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [onLanding]);

  const { count: cartCount } = useCart();
  const { balance: walletBalance, ready: walletReady, loadFailed: walletFailed } = useWallet();
  // A failed read is not a balance. The chip's existing contract is
  // "never a misleading ₹0" (see `MobileDrawer`'s prop comment), and a
  // read that answered nothing is exactly that case — the explanation
  // belongs on /wallet, which has room for it.
  const walletKnown = walletReady && !walletFailed;
  const { count: wishlistCount } = useWishlist();
  const { role, ready: authReady, isSignedIn, switchToShopping, switchToSelling } = useAuth();
  const isSeller = authReady && role === "seller";
  // Admin has no persisted "mode" the way a seller does — `AdminShell`'s
  // "View site" is a plain link out, so the way back is a plain link too.
  const isAdmin = authReady && role === "admin";

  // This header only renders on a non-`/seller` route (see the doc
  // comment above) — a seller landing here (any way other than the
  // toggle below) is, by definition, shopping. Keeps the persisted
  // `sellerMode` honest for `SellerShell`'s toggle label after the user
  // switches back.
  useEffect(() => {
    if (isSeller) switchToShopping();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSeller]);

  function handleSwitchToSelling() {
    switchToSelling();
    router.push("/seller");
  }

  /*
   * The catalogue strip. One node, two homes (2026-09-05).
   *
   * On `/` it stays where M52 put it: centred in the single floating bar
   * over the hero, absolutely positioned so it shares the row with
   * nothing. On every other route it is the header's **second row** —
   * see `.navBar` — which is what made the owner's six-item nav possible
   * at all. The old single row had 1092px for the lockup, six labels, a
   * typable search field and five controls, and it demonstrably could not
   * hold them: `e2e/tests/header-capacity.spec.ts` exists because that
   * exact set rendered a 0px-wide search box at every width from 1190 to
   * 1920. Splitting the rows removes the competition rather than
   * re-refereeing it.
   *
   * Each tab is still a plain link to its hub; the dropdown (M56) is a
   * shortcut panel revealed on hover or focus-within — CSS-only,
   * absolutely positioned, so it takes no width from the row it sits in
   * and keyboard users reach every entry by tabbing through it.
   */
  const nav = (
    <nav className={styles.nav} aria-label="Primary">
      {navItems.map((item) => {
        const menu = navMenus?.[item.href];
        return (
          <div key={item.href + item.label} className={styles.navItem}>
            <Link href={item.href} className={styles.navLink}>
              {item.label}
              {item.href === "/shop" && <FoodComingSoonTag className={styles.navSoonTag} />}
            </Link>
            {menu && menu.length > 0 && (
              <div className={styles.navMenu}>
                <div className={styles.navMenuPanel}>
                  {menu.map((link) => (
                    <Link
                      key={link.href + link.label}
                      href={link.href}
                      className={styles.navMenuLink}
                    >
                      {link.label}
                      {link.soon && <SoonTag className={styles.navMenuSoon} />}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  // The logo is in the bar from first paint on every route, `/` included
  // (owner, 2026-11-21 — this retires the M56/D8 hero-to-bar handover).

  return (
    <header
      className={clsx(styles.header, onLanding && styles.landing, SEASON.theme && styles.seasonal)}
      data-revealed={onLanding ? String(revealed) : undefined}
      data-tucked={onLanding ? String(tucked) : undefined}
    >
      <div className={clsx("container", "container-wide", styles.row)}>
        <Link href="/" className={styles.logo} aria-label="Homekrafted — home">
          <img src="/images/site/logo.svg" alt="Homekrafted" className={styles.logoMark} />
        </Link>

        {/* Was a `<Link href="/shop">` dressed as a search box — a dead
            affordance, since nothing in the app could search. Real form
            now; the pill styling moved into `SearchForm.module.css`.

            **It is a sibling of the actions run, not a member of it
            (2026-09-05).** While the nav shared this row the field was
            the last thing in a queue of controls and got whatever they
            left — which for a long time was nothing (a 0px input; see
            `header-capacity.spec.ts`). With the tabs on their own row it
            is the row's middle and takes the slack, which is the shape
            every catalogue site uses and the reason it can now be wide
            enough to read a query back to you.

            On `/` too since the client's seasonal mockup (2026-11-24),
            which draws the field in the bar beside the tabs. */}
        {/* Home, desktop (2026-12-01, client): where we deliver sits in the
            right-hand run beside the search and the icons, instead of on a
            line of its own — one row shorter. Below 1190px it keeps its
            own line (`.deliveryRow`), where the row has no room. */}
        {onLanding && (
          <div className={styles.deliveryInline}>
            <DeliveryLine />
          </div>
        )}

        <div className={styles.searchSlot}>
          <SearchForm className={styles.searchPill} />
        </div>

        <div className={styles.actions}>
          {/* Icon-only, and the label is a real accessible name rather than
              a visible one. The labelled version was 147px wide and the
              header row has no 147px to give — with it in place the row
              overran the 1180px container by 145px, which put the cart
              icon 59px off the right edge of a 1280px screen where
              `overflow-x: hidden` made it unreachable rather than merely
              ugly. The affordance stays discoverable three other ways:
              the `title` tooltip here, the drawer's labelled "Switch to
              selling" row below 1190px, and `SellerShell`'s own "Switch
              to shopping" mirror on the other side of the toggle. */}
          {isSeller && (
            <button
              type="button"
              className={clsx(styles.sellerModePill, styles.hideOnMobile)}
              onClick={handleSwitchToSelling}
              aria-label="Switch to selling"
              title="Switch to selling"
            >
              <Store size={16} strokeWidth={1.7} />
            </button>
          )}

          {/* The admin mirror of the seller pill above, same reasoning for
              being icon-only (the row has no width for a label) and the
              same three-way discoverability: `title` tooltip here, the
              labelled drawer row below 1190px, and `AdminShell`'s "View
              site" on the other side. A `Link`, not a button — there is no
              mode state to flip, `/admin` is just a place. */}
          {isAdmin && (
            <Link
              href="/admin"
              className={clsx(styles.sellerModePill, styles.hideOnMobile)}
              aria-label="Switch to admin panel"
              title="Switch to admin panel"
            >
              <ShieldCheck size={16} strokeWidth={1.7} />
            </Link>
          )}

          {/* The amount is hidden below the mobile breakpoint, which left
              this link with an icon and no accessible name at all — a
              screen reader announced "link". The label names the
              destination and carries the balance where it is known, so it
              says the same thing at both widths. */}
          {!onLanding && isSignedIn && (
            <Link
              href="/wallet"
              className={styles.walletChip}
              aria-label={walletKnown ? `Wallet, ${formatCurrency(walletBalance)}` : "Wallet"}
            >
              <Wallet size={17} strokeWidth={1.7} />
              <span className={styles.walletAmount}>
                {walletKnown ? formatCurrency(walletBalance) : "…"}
              </span>
            </Link>
          )}

          <Link
            href="/account/wishlist"
            className={clsx(styles.utilityIcon, styles.hideOnMobile, styles.wishlistButton)}
            aria-label={`Wishlist, ${wishlistCount} item${wishlistCount === 1 ? "" : "s"}`}
          >
            <Heart size={21} strokeWidth={1.6} />
            {wishlistCount > 0 ? <span className={styles.wishlistBadge}>{wishlistCount}</span> : null}
          </Link>

          <Link
            href="/account/profile"
            className={clsx(styles.utilityIcon, styles.hideOnMobile)}
            aria-label="Account"
          >
            <User size={21} strokeWidth={1.6} />
          </Link>

          <Link
            href="/checkout"
            className={clsx(styles.utilityIcon, styles.cartButton)}
            aria-label={`Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}`}
          >
            <ShoppingCart size={21} strokeWidth={1.6} />
            {cartCount > 0 ? <span className={styles.cartBadge}>{cartCount}</span> : null}
          </Link>

          <button
            type="button"
            className={styles.hamburger}
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
          >
            <Menu size={20} strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {/* Phones and tablets (≤1190px), inner routes (2026-12-04): the
          search field on a row of its own, where the row above has no room
          for it. Below 1190 it used to live only inside the drawer — two
          taps and a hunt on a marketplace whose first question is "find
          me…". Not on `/` (its bar is the client's composition) nor on
          `/search`, which has its own field. After the main row on purpose:
          `header-capacity.spec.ts` reads the first search form in the
          header as the desktop one. */}
      {!onLanding && !pathname.startsWith("/search") && (
        <div className={styles.mobileSearch}>
          <div className={clsx("container", "container-wide")}>
            <SearchForm className={styles.mobileSearchPill} />
          </div>
        </div>
      )}

      {onLanding && (
        <div className={styles.deliveryRow}>
          <DeliveryLine />
        </div>
      )}

      {/*
        The catalogue row (2026-09-05). Full-bleed ground, its own
        hairline, the same wide container as the row above so the tabs
        line up under the lockup.

        Only on inner routes: `/`'s bar floats over the hero and carries
        the tabs centred in its single row (M52), and a second strip
        under a transparent bar would be two washes over the same
        photograph.

        It is hidden at the same 1190px the tabs always were — below that
        the drawer is the navigation, and it now carries all six.
      */}
      {/* On `/` too since 2026-11-29: the client's eleven tabs do not fit
          beside the search field in one row, so the home bar keeps the
          strip as its second row like every other page. */}
      <div className={styles.navBar}>
        <div className={clsx("container", "container-wide", styles.navBarInner)}>{nav}</div>
      </div>

      <MobileDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        navItems={drawerItems}
        secondaryItems={secondaryItems}
        walletBalance={walletKnown ? walletBalance : undefined}
        onSwitchToSelling={isSeller ? handleSwitchToSelling : undefined}
        showAdminSwitch={isAdmin}
      />
    </header>
  );
}
