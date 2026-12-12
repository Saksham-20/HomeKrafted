/**
 * The browse state of a listing screen.
 *
 * A fork of `client/components/browse/useBrowseFilters.ts` that keeps its
 * **codec** and drops its **transport**. `lib/browse-params.ts` is
 * imported unchanged, so a deep link decodes here exactly as it does on
 * the web — `homekrafted.in/shop?category=pickles&diet=vegetarian` opens
 * the same narrowed screen in the app (A8) — and the slug↔id mapping,
 * the unknown-slug rule and the price clamp all arrive with it.
 *
 * **Nothing is written back.** The web's writer is three quarters of that
 * file and every line of it is browser machinery: `router.replace` over
 * `push` (a checkbox is not a history entry), `router.replace` over
 * `history.replaceState` (the App Router restores its own
 * `renderedSearch` and the query is gone before `popstate` fires), the
 * 250 ms debounce (`replace` refetches the RSC payload), the popstate
 * adopter, the first-write guard, and the merge that preserves a
 * `utm_source` somebody shared. None of it has an equivalent here: a
 * screen is not re-fetched when its state changes, Back pops a stack that
 * kept this screen mounted, and there is no address bar to preserve
 * anything in.
 *
 * The one thing the URL bought that a phone still wants is **sharing a
 * narrowed view**, and that is a share sheet writing a `homekrafted.in`
 * link from this state — `browseParamsToQuery` is right there, and it is
 * A8's job, not a reason to run a writer nobody reads.
 *
 * **`priceBounds` is guarded here and is not on the web.** `ShopClient`
 * computes `Math.min(...prices)` with no empty-list check, so an empty
 * food response hands `Infinity`/`-Infinity` to the slider and to the
 * clamp; `GiftsClient`, the same machinery one directory over, has the
 * guard. Two screens, one derivation, two behaviours — so the shared
 * version takes the guard.
 */
import { useCallback, useMemo, useState } from "react";

import {
  DEFAULT_BROWSE_PARAMS,
  parseBrowseParams,
  type BrowseSortKey,
  type BrowseView,
  type ShippingScopeFilter,
} from "@shared/browse-params";
import {
  isOnSale,
  productMatchesFacets,
  productShelves,
  type FacetSelection,
} from "@shared/browse-facets";
import type { Category, DietaryTag, Occasion, Product, ProductTag } from "@shared/types";

/**
 * What a listing costs for sorting and for the price facet — the payable
 * figure, so a storefront sale sorts and filters on what is actually
 * charged rather than on the struck-through number.
 */
export function priceOf(product: Product): number {
  const weight =
    product.weightOptions.find((w) => w.sku === product.defaultWeightSku) ??
    product.weightOptions[0];
  return weight ? (weight.salePrice ?? weight.price) : 0;
}

/** `[min, max]` over the loaded set, or `null` when there is nothing to bound. */
export function priceBoundsOf(products: Product[]): [number, number] | null {
  if (products.length === 0) return null;
  const prices = products.map(priceOf);
  return [Math.min(...prices), Math.max(...prices)];
}

export interface BrowseChip {
  key: string;
  label: string;
  remove: () => void;
}

/**
 * Which facets this screen actually owns.
 *
 * **A facet a screen does not apply must not be decoded either**, and the
 * web gets this wrong in a way that is worse on a phone. `GiftsClient`
 * hard-codes `dietary: new Set()` into its predicate while
 * `useBrowseFilters` still decodes `?diet=` into state and re-serialises
 * it on every write — so `/gifts?diet=vegan` keeps the parameter in the
 * address bar permanently, filters nothing, and shows no removable chip,
 * because `activeChips` has no diet entry. Invisible, unremovable state
 * on a shared link. The same shape here would be a held set that changes
 * nothing and an "N filters" count that over-reports.
 *
 * Dietary is `/shop`'s facet: a craft carries no dietary tags, so
 * applying it on `/gifts` filters the grid to zero and decoding it
 * without applying it is dead state. `view` is `/shop`'s too — there is
 * no kitchens/dishes question on a product grid.
 */
export interface BrowseFacetsOwned {
  dietary?: boolean;
  view?: boolean;
}

export interface UseBrowseFiltersArgs {
  products: Product[];
  categories: Category[];
  occasions: Occasion[];
  /** A deep link's query string, if this screen was opened by one. */
  initialQuery?: string;
  /** Defaults to every facet — `/shop`'s set. */
  facets?: BrowseFacetsOwned;
}

export function useBrowseFilters({
  products,
  categories,
  occasions,
  initialQuery = "",
  facets = {},
}: UseBrowseFiltersArgs) {
  const ownsDietary = facets.dietary ?? true;
  const ownsView = facets.view ?? true;
  const bounds = useMemo(() => priceBoundsOf(products), [products]);

  const bySlug = useMemo(
    () => ({
      // Slugs, not ids: `?category=pickles` is legible, it is what every
      // shared link and every home-page tile already carries, and `ct3`
      // would tie a shareable URL to a primary key.
      categoryId: new Map(categories.map((c) => [c.slug, c.id])),
      categorySlug: new Map(categories.map((c) => [c.id, c.slug])),
      occasionId: new Map(occasions.map((o) => [o.slug, o.id])),
    }),
    [categories, occasions],
  );

  const initial = useMemo(() => {
    const params = initialQuery ? parseBrowseParams(initialQuery) : DEFAULT_BROWSE_PARAMS;
    // An unknown slug resolves to nothing rather than to an empty grid —
    // a link to a shelf that has since been renamed shows the catalogue,
    // not "Nothing matches".
    const ids = (slugs: string[], lookup: Map<string, string>) =>
      new Set(slugs.map((slug) => lookup.get(slug)).filter((id): id is string => Boolean(id)));
    return {
      categories: ids(params.categories, bySlug.categoryId),
      occasions: ids(params.occasions, bySlug.occasionId),
      // Not decoded when the screen does not apply it — see
      // `BrowseFacetsOwned`. A held set that changes nothing is state
      // nobody can see and nobody can clear.
      dietary: new Set(ownsDietary ? params.dietary : []),
      tags: new Set(params.tags),
      sale: params.sale,
      shipping: new Set(params.shipping),
      price: params.price,
      view: ownsView ? params.view : "kitchens",
      sort: params.sort,
    };
    // Deliberately computed once. Re-decoding when `categories` arrives
    // would reset a filter the buyer has since changed by hand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(initial.categories);
  const [selectedOccasions, setSelectedOccasions] = useState<Set<string>>(initial.occasions);
  const [selectedDietary, setSelectedDietary] = useState<Set<DietaryTag>>(initial.dietary);
  const [selectedTags, setSelectedTags] = useState<Set<ProductTag>>(initial.tags);
  const [saleOnly, setSaleOnly] = useState(initial.sale);
  const [selectedShipping, setSelectedShipping] = useState<Set<ShippingScopeFilter>>(
    initial.shipping,
  );
  const [price, setPrice] = useState<[number, number] | null>(initial.price);
  const [sort, setSort] = useState<BrowseSortKey>(initial.sort);
  const [view, setView] = useState<BrowseView>(initial.view);

  /**
   * The live range, clamped to what is actually loaded.
   *
   * Held as `null` for "not narrowed" rather than as a pair equal to the
   * bounds, because the bounds move when the catalogue does: storing
   * `[80, 400]` on Tuesday and comparing it to Wednesday's `[80, 520]`
   * makes an untouched slider read as an active filter.
   */
  const priceRange = useMemo<[number, number] | null>(() => {
    if (!bounds || !price) return null;
    return [Math.max(bounds[0], price[0]), Math.min(bounds[1], price[1])];
  }, [bounds, price]);

  const priceNarrowed = priceRange !== null;

  const counts = useMemo(() => {
    const category = new Map<string, number>();
    const occasion = new Map<string, number>();
    const dietary = new Map<string, number>();
    const tag = new Map<string, number>();
    const shipping = new Map<string, number>();
    let sale = 0;
    for (const product of products) {
      // Every shelf a listing sits on, primary and M58 extras — see
      // `browse-facets.ts#productShelves`. Counting `categoryId` alone
      // renders a populated shelf as a dimmed, disabled "0".
      for (const shelf of productShelves(product)) {
        category.set(shelf, (category.get(shelf) ?? 0) + 1);
      }
      for (const id of product.occasionIds) occasion.set(id, (occasion.get(id) ?? 0) + 1);
      for (const t of product.dietary) dietary.set(t, (dietary.get(t) ?? 0) + 1);
      for (const t of product.tags) tag.set(t, (tag.get(t) ?? 0) + 1);
      shipping.set(
        product.shippingScope ?? "local",
        (shipping.get(product.shippingScope ?? "local") ?? 0) + 1,
      );
      if (isOnSale(product)) sale += 1;
    }
    return { category, occasion, dietary, tag, shipping, sale };
  }, [products]);

  const selection = useMemo<FacetSelection>(
    () => ({
      categories: selectedCategories,
      occasions: selectedOccasions,
      dietary: selectedDietary,
      tags: selectedTags,
      sale: saleOnly,
      shipping: selectedShipping,
    }),
    [selectedCategories, selectedOccasions, selectedDietary, selectedTags, saleOnly, selectedShipping],
  );

  const filtered = useMemo(
    () =>
      products.filter((product) => {
        if (!productMatchesFacets(product, selection)) return false;
        if (!priceRange) return true;
        const value = priceOf(product);
        return value >= priceRange[0] && value <= priceRange[1];
      }),
    [products, selection, priceRange],
  );

  const activeCount =
    selectedCategories.size +
    selectedOccasions.size +
    selectedDietary.size +
    selectedTags.size +
    selectedShipping.size +
    (saleOnly ? 1 : 0);

  const clearFilters = useCallback(() => {
    setSelectedCategories(new Set());
    setSelectedOccasions(new Set());
    setSelectedDietary(new Set());
    setSelectedTags(new Set());
    setSelectedShipping(new Set());
    setSaleOnly(false);
    setPrice(null);
  }, []);

  /** Add or remove one value from a facet, without mutating the held set. */
  function toggler<T>(setter: (update: (prev: Set<T>) => Set<T>) => void) {
    return (value: T) =>
      setter((prev) => {
        const next = new Set(prev);
        if (next.has(value)) next.delete(value);
        else next.add(value);
        return next;
      });
  }

  return {
    // facets
    selectedCategories,
    toggleCategory: toggler(setSelectedCategories),
    selectedOccasions,
    toggleOccasion: toggler(setSelectedOccasions),
    selectedDietary,
    toggleDietary: toggler(setSelectedDietary),
    selectedTags,
    toggleTag: toggler(setSelectedTags),
    selectedShipping,
    toggleShipping: toggler(setSelectedShipping),
    saleOnly,
    setSaleOnly,
    priceBounds: bounds,
    priceRange,
    setPrice,
    priceNarrowed,
    // view
    sort,
    setSort,
    view,
    setView,
    // what this screen owns — the sheet reads it rather than being told
    // twice, so a facet cannot be offered by one and ignored by the other
    ownsDietary,
    ownsView,
    // derived
    counts,
    filtered,
    activeCount,
    clearFilters,
  };
}
