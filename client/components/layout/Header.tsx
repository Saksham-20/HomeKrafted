import { getCategories, getOccasions, getPrimaryNav, getSecondaryNav } from "@/lib/api";
import { SEASON } from "@/lib/season";
import { HeaderClient, type NavMenuLink } from "./HeaderClient";

/** The desktop tab the `soon` items fold under (2026-11-29) — a real hub page, like every tab. */
const comingSoonTab = { label: "Coming soon", href: "/coming-soon" };

/**
 * Server wrapper: fetches nav from the mock `lib/api` layer, then hands
 * plain serialisable props to the interactive client header. The cart
 * badge (M3) and wallet chip (M6) are no longer fetched here — `HeaderClient`
 * reads them straight from `useCart()`/`useWallet()` since both are real
 * cross-page client state now. Swapping `lib/api` for real fetches in M8
 * doesn't touch this component.
 */
export async function Header() {
  // The drawer shows the client's menu (2026-11-29) and the secondary
  // group under it; the desktop strip shows the menu with its coming-soon
  // items folded into one tab (below).
  const [primaryItems, secondaryItems, categories, occasions] = await Promise.all([
    getPrimaryNav(),
    getSecondaryNav(),
    getCategories(),
    getOccasions(),
  ]);

  /**
   * Dropdown panels under the three catalogue tabs (M56, owner: "the
   * buttons already are there — add different things there"). Built here
   * so the links come from the live category/occasion tables rather than
   * a second hand-kept list, and keyed by the tab's href so a renamed
   * label keeps its menu. Absolutely positioned in CSS — the row's
   * 1092px capacity arithmetic is untouched.
   *
   * Six category rows a side, not the whole table: a dropdown is a
   * shortcut, and `/shop`'s sidebar is where the full list lives.
   */
  // The season's tab, after Home, while the season is dressed (2026-11-24;
  // moved after Home on 2026-11-29 with the client's menu). Added here,
  // once, so the tab strip and the phone drawer both carry it.
  const navItems = SEASON.theme
    ? primaryItems.flatMap((item) =>
        item.href === "/" ? [item, { label: SEASON.nav.label, href: SEASON.nav.href }] : [item],
      )
    : primaryItems;

  // The desktop strip (2026-11-29): the `soon` items fold into one Coming
  // soon tab where the first of them stood; the drawer keeps all of them
  // in the client's order.
  const soonItems = navItems.filter((item) => item.soon);
  const firstSoon = navItems.findIndex((item) => item.soon);
  const desktopItems =
    firstSoon < 0
      ? navItems
      : [
          ...navItems.slice(0, firstSoon).filter((item) => !item.soon),
          comingSoonTab,
          ...navItems.slice(firstSoon).filter((item) => !item.soon),
        ];

  const foodCategories = categories.filter((c) => c.group !== "craft").slice(0, 6);
  const craftCategories = categories.filter((c) => c.group === "craft");
  // The first handful in table order — deliberately not "next upcoming",
  // which would need the clock during SSR (the M12 React #418 rule).
  const menuOccasions = occasions.slice(0, 6);

  const navMenus: Record<string, NavMenuLink[]> = {
    "/shop": [
      { href: "/shop", label: "Browse kitchens" },
      { href: "/shop?view=dishes", label: "All dishes" },
      ...foodCategories.map((c) => ({ href: `/shop?category=${c.slug}`, label: c.name })),
      { href: "/shop?ship=national", label: "Ships pan-India" },
      { href: "/snacks", label: "Snacks on WhatsApp" },
      { href: "/meal-plans", label: "Meal plans" },
    ],
    "/gifts": [
      { href: "/gifts", label: "All gifts" },
      ...craftCategories.map((c) => ({ href: `/gifts?category=${c.slug}`, label: c.name })),
      { href: "/hamper", label: "Gift hampers" },
      { href: "/gifts?sale=1", label: "On sale" },
    ],
    "/collections": [
      ...menuOccasions.map((o) => ({ href: `/collections/${o.slug}`, label: o.name })),
      { href: "/collections", label: "All occasions & guides" },
    ],
    [comingSoonTab.href]: soonItems.map((item) => ({ href: item.href, label: item.label, soon: true })),
  };

  return (
    <HeaderClient
      navItems={desktopItems}
      drawerItems={navItems}
      secondaryItems={secondaryItems}
      navMenus={navMenus}
    />
  );
}
