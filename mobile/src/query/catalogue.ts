/**
 * The browse reads, and the one thing every screen here must get right.
 *
 * **Coordinates are part of the key.** That is what replaces the web's
 * `hk_loc` cookie and the `router.refresh()` that follows a move: a
 * screen cannot end up showing the previous area's listings under a
 * header naming the new one, because the query for the new area is a
 * different query. It also means "no location" is a real cached state
 * rather than a missing one — `coordsKey(undefined)` is `null`, and the
 * unfiltered catalogue is what the server answers.
 *
 * **`getFoodProducts` and `getCraftProducts`, never `getProducts`.**
 * `/shop` used the unfiltered reader for months, so a screen headed
 * "Homemade Food" listed candles, jewellery and art prints and offered
 * craft categories as filters — 8 crafts among 16 listings. The doc
 * comment on `getFoodProducts` records that defect; using `getProducts`
 * on a browse screen re-creates it. `getProducts` is for search and for
 * the curated hubs, which genuinely span both halves.
 *
 * **`GET /vendors` is `take: 60`, ascending by name, with no pagination
 * parameter.** Past sixty kitchens the map built from it silently misses
 * everybody after roughly 'M', and the screens that resolve a maker's
 * name through it start rendering blanks. `buildKitchens` already drops a
 * listing whose vendor is missing rather than heading a card
 * "undefined" — so the visible symptom is a kitchen quietly absent from
 * its own grid. Nothing here can fix that; it needs a server change, and
 * it is written down so the first person to see it does not go looking
 * in the app.
 */
import { useQuery } from "@tanstack/react-query";

import {
  getCollection,
  getCollectionByOccasion,
  getCollections,
  getCategories,
  getOccasion,
  getOccasions,
} from "@shared/api/catalog";
import {
  getCraftProducts,
  getFoodProducts,
  getHamperProducts,
  getProducts,
} from "@shared/api/products";
import { getSnacks } from "@shared/api/snacks";
import { getVendors } from "@shared/api/vendors";
import type { Coords } from "@shared/geo";

/** A stable, serialisable key fragment. `undefined` is a state, not an absence. */
export function coordsKey(coords?: Coords): [number, number] | null {
  return coords ? [coords.lat, coords.lng] : null;
}

export function useFoodProducts(coords?: Coords) {
  return useQuery({
    queryKey: ["products", "food", coordsKey(coords)],
    queryFn: () => getFoodProducts(coords),
  });
}

export function useCraftProducts(coords?: Coords) {
  return useQuery({
    queryKey: ["products", "craft", coordsKey(coords)],
    queryFn: () => getCraftProducts(coords),
  });
}

/**
 * Hampers — `Product` rows carrying `isHamper`, browsed as a filter.
 *
 * There is no builder and no `Hamper` table behind this: a HomeKrafter
 * lists a hamper they assemble and price themselves, and the flag must
 * stay **only** a filter. The moment it decides visibility, pricing or
 * eligibility, "a hamper is an ordinary listing" stops being true and the
 * duplication M18 deleted comes back. A hamper therefore also appears in
 * Food, in Gifts, in search and in its category — hiding it there would
 * cost the kitchen sales for ticking a box.
 */
export function useHamperProducts(coords?: Coords) {
  return useQuery({
    queryKey: ["products", "hamper", coordsKey(coords)],
    queryFn: () => getHamperProducts(coords),
  });
}

export function useVendors() {
  return useQuery({ queryKey: ["vendors", "all"], queryFn: getVendors });
}

export function useCategories() {
  return useQuery({ queryKey: ["categories", "all"], queryFn: getCategories });
}

export function useOccasions() {
  return useQuery({ queryKey: ["occasions", "all"], queryFn: getOccasions });
}

/**
 * The curated hubs' reads.
 *
 * **`getCollections()` is the one query, and it is fetched once.**
 * `getCollectionByOccasion` has no endpoint of its own — it pulls the
 * entire collections list and filters it — and the guide page pulls the
 * whole occasions table only to resolve one back-link. On the web that is
 * three and four full lists per render; here they are the same cached
 * queries every other screen already holds, so the hub and a guide share
 * one fetch apiece.
 */
export function useCollections() {
  return useQuery({ queryKey: ["collections", "all"], queryFn: getCollections });
}

export function useCollection(slug: string) {
  return useQuery({ queryKey: ["collections", "slug", slug], queryFn: () => getCollection(slug) });
}

export function useOccasion(slug: string) {
  return useQuery({ queryKey: ["occasions", "slug", slug], queryFn: () => getOccasion(slug) });
}

export function useCollectionByOccasion(occasionId: string | undefined) {
  return useQuery({
    queryKey: ["collections", "occasion", occasionId],
    queryFn: () => getCollectionByOccasion(occasionId as string),
    enabled: Boolean(occasionId),
  });
}

/**
 * The whole catalogue, both halves — for the curated surfaces only.
 *
 * `getProducts` is the reader `/shop` must never use (it is what put
 * candles on a screen headed "Homemade Food"), and it is the right one
 * here: an occasion hub and a gift guide deliberately span food and
 * craft, which is the whole point of an occasion.
 *
 * **Coordinates are passed, and the web does not pass them.**
 * `/collections/[occasion]` and `/guides/[slug]` are the only product
 * grids in the product that call `getProducts()` with no `near`, so a
 * guide can show a listing from a kitchen that does not deliver to the
 * person reading it — a shopping surface pointing at something
 * unbuyable. Location is still never a gate: no coordinates means the
 * server returns everything, exactly as before. The cost is that a
 * curated list can come back shorter than it was merchandised, which the
 * empty state names and offers the area picker for; the alternative
 * costs somebody a tap into a listing they cannot have.
 *
 * **`pageSize` is capped at 100 server-side** (`@Max(100)` on the DTO —
 * a request for 200 is a 400), so a collection whose `productIds` reach
 * past the first hundred cannot be completed from the client. Closing
 * that needs a by-ids product endpoint; it is a server dependency, not
 * something to work around here.
 */
export function useAllProducts(coords?: Coords) {
  return useQuery({
    queryKey: ["products", "all", coordsKey(coords)],
    queryFn: () => getProducts(coords),
  });
}

/**
 * The snacks menu.
 *
 * Browsable, and that is where it stops: `snacks.hasCartOnWeb` and
 * `hasCheckoutOnWeb` are both false, so there is no cart on any surface
 * and the WhatsApp message **is** the order. Read the flags through
 * `isChannelEnabled` / `getChannelRule`, never by reaching into
 * `CHANNEL_RULES` — see `src/snacks/`.
 */
export function useSnacks(coords?: Coords) {
  return useQuery({
    queryKey: ["snacks", "menu", coordsKey(coords)],
    queryFn: () => getSnacks(coords),
  });
}
