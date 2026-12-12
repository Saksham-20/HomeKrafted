/**
 * Every icon the app uses, and the only place `lucide-react-native` is
 * imported from.
 *
 * **The barrel ships 3,616 icons.** Measured: switching the tab bar's
 * five icons from `import { Home } from "lucide-react-native"` to the
 * per-icon subpaths took the bundle from **3,293 modules to a fraction of
 * that**. Metro does not tree-shake, so a barrel import is the whole
 * library — the same rule this repo already writes down for
 * `client/lib/api/index.ts`, which re-exports a 92 KB admin client, and
 * for `client/lib/data`, whose 204 KB of fixtures the app stubs out.
 *
 * `test/no-barrel-imports.spec.ts` fails the build on a bare
 * `from "lucide-react-native"` anywhere in the app.
 *
 * The web uses `lucide-react` for line icons, so these are the same
 * drawings at the same stroke weight — brand identity, not a lookalike
 * set.
 *
 * Two naming traps: the subpaths are **kebab-case** and do not always
 * match the export (`icons/house`, not `icons/home`), and each subpath is
 * a **default** export, not a named one.
 */
export { default as Gift } from "lucide-react-native/icons/gift";
export { default as House } from "lucide-react-native/icons/house";
export { default as Receipt } from "lucide-react-native/icons/receipt";
export { default as User } from "lucide-react-native/icons/user";
export { default as UtensilsCrossed } from "lucide-react-native/icons/utensils-crossed";

// A3 — browse. Each is a control's only label-bearing mark, so each is
// drawn beside real text or inside an `IconButton` that carries one; none
// of them is the accessible name of anything.
export { default as ArrowLeft } from "lucide-react-native/icons/arrow-left";
export { default as ChevronDown } from "lucide-react-native/icons/chevron-down";
export { default as MapPin } from "lucide-react-native/icons/map-pin";
export { default as Search } from "lucide-react-native/icons/search";
export { default as SlidersHorizontal } from "lucide-react-native/icons/sliders-horizontal";
export { default as X } from "lucide-react-native/icons/x";

// A5 — the account surfaces. Same rule: each is drawn beside real text or
// inside a control that carries its own label.
export { default as Bell } from "lucide-react-native/icons/bell";
export { default as Heart } from "lucide-react-native/icons/heart";
export { default as Mail } from "lucide-react-native/icons/mail";
export { default as MessageCircle } from "lucide-react-native/icons/message-circle";
export { default as MessageSquare } from "lucide-react-native/icons/message-square";
export { default as Star } from "lucide-react-native/icons/star";

// The control kit — a checkbox's tick and the segmented control's marks.
export { default as Check } from "lucide-react-native/icons/check";

// The trust list: a met signal and one still to come. Drawn beside the
// signal's own words, never as the only thing saying which is which.
export { default as Circle } from "lucide-react-native/icons/circle";
export { default as ShieldCheck } from "lucide-react-native/icons/shield-check";

// The account list — a leading mark per row and the chevron that says a
// row goes somewhere. Each is drawn beside the row's own words.
export { default as ChevronRight } from "lucide-react-native/icons/chevron-right";
export { default as Wallet } from "lucide-react-native/icons/wallet";
export { default as MapPin2 } from "lucide-react-native/icons/map-pin-house";
export { default as CalendarDays } from "lucide-react-native/icons/calendar-days";
export { default as LifeBuoy } from "lucide-react-native/icons/life-buoy";
export { default as Ticket } from "lucide-react-native/icons/ticket";

// Empty states — one line mark each, drawn in a tinted disc and hidden
// from assistive tech. Never the only thing saying the screen is empty.
export { default as ShoppingBag } from "lucide-react-native/icons/shopping-bag";
export { default as PackageOpen } from "lucide-react-native/icons/package-open";

// Zomato/Swiggy/Amazon UI enhancements
export { default as Clock } from "lucide-react-native/icons/clock";
export { default as Flame } from "lucide-react-native/icons/flame";
export { default as Sparkles } from "lucide-react-native/icons/sparkles";
export { default as Tag } from "lucide-react-native/icons/tag";
export { default as Award } from "lucide-react-native/icons/award";
export { default as Leaf } from "lucide-react-native/icons/leaf";
export { default as Truck } from "lucide-react-native/icons/truck";
// HomeKrafter / Seller portal
export { default as Plus } from "lucide-react-native/icons/plus";
