import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BooleanField } from '../../common/decorators/boolean-field.decorator';

export type ProductSort = 'most-loved' | 'price-asc' | 'price-desc' | 'nearest';

/**
 * Mirrors `ShopClient.tsx`'s filter/sort semantics exactly: `category`/
 * `occasion`/`dietary`/`vendor` are comma-separated slug (or, for
 * `dietary`, frontend-tag) lists matched with OR-within/AND-across-groups
 * — the same rule `ShopClient`'s `filtered` memo applies for its
 * multi-select checkboxes. `minPrice`/`maxPrice` and `sort` compare
 * against the same basis `ShopClient`'s local `priceOf()` uses: the
 * product's `defaultWeightSku` price, not any/every weight option.
 */
export class ListProductsQueryDto {
  /**
   * Free-text search. Case-insensitive substring across the product name,
   * its description, its category name and its HomeKrafter's name — so
   * "pickle", "Sector 35" and a maker's own name all find something.
   *
   * Substring rather than full-text on purpose at this catalogue size:
   * Postgres FTS would need a tsvector column, a trigger to keep it fresh
   * and a migration, and would still lose to `ILIKE` on the two-word
   * queries people actually type ("mango pick"). Revisit when the
   * catalogue outgrows a sequential scan — recorded in
   * `docs/PRODUCTION-AUDIT.md` phase 4.
   */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  q?: string;

  /** Comma-separated category slugs, OR-matched. */
  @IsOptional()
  @IsString()
  category?: string;

  /** Comma-separated occasion slugs, OR-matched. */
  @IsOptional()
  @IsString()
  occasion?: string;

  /** Comma-separated vendor slugs, OR-matched. */
  @IsOptional()
  @IsString()
  vendor?: string;

  /** Comma-separated frontend dietary tags (e.g. "vegetarian,gluten-free"), OR-matched. */
  @IsOptional()
  @IsString()
  dietary?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @BooleanField()
  featured?: boolean;

  /**
   * `true` for ready-made gift hampers only, `false` for everything else,
   * omitted for both.
   *
   * Three states rather than two: `/hamper` asks for `true`, and a caller
   * that wants an ordinary catalogue without hampers in it can ask for
   * `false`. Leaving it out returns everything, which is what `/shop`
   * wants — a hamper is a listing like any other and hiding it from the
   * main catalogue would cost a HomeKrafter sales.
   */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @BooleanField()
  isHamper?: boolean;

  /**
   * `food` or `craft` (M20). Omitted returns both, which is what `/shop`
   * and search want — the split is a browse convenience, not a partition,
   * and a buyer searching "candle" should find one wherever they are.
   *
   * `/gifts` asks for `craft`.
   */
  @IsOptional()
  @IsIn(['food', 'craft'])
  kind?: 'food' | 'craft';

  /**
   * G1 — attribute filters, as `?attr[metal]=brass,copper&attr[scent_family]=floral`.
   *
   * **OR within one attribute, AND across attributes** — the facet model
   * the whole browse layer already uses. Ticking two metals widens; adding
   * a scent narrows. The alternative (OR everywhere) is what made today's
   * page return every earring *plus* every for-her item when a buyer
   * wanted the ones that are both.
   *
   * A key nothing knows about matches nothing rather than being refused: a
   * stale bookmark should return an honest empty page with its filters
   * shown, not a 400 a buyer cannot act on. Parsed defensively — it is a
   * URL, so it comes from anybody.
   */
  @IsOptional()
  @IsObject()
  attr?: Record<string, string>;

  /**
   * Who the gift is for, as `?recipient=her,kids`. Shorthand for
   * `attr[recipient]`, because it is one of the three controls the gift
   * finder sentence *is* and a readable URL is worth one alias. Both
   * spellings mean the same rows; supplying both ORs them together.
   */
  @IsOptional()
  @IsString()
  recipient?: string;

  /**
   * Only these listings, as `?ids=a,b,c` (2026-12-13) — the shopper's
   * "Recently viewed" shelf, whose ids live on their own device. Still the
   * public browse: a listing that is no longer live simply is not returned.
   * The first `MAX_IDS_FILTER` are used.
   */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  ids?: string;

  /**
   * `ready_to_ship` or `made_to_order` (`Product.fulfilment`).
   *
   * A listing that never answered matches **neither** — absence is not an
   * answer, so nothing is quietly advertised as ready to post on a maker's
   * behalf.
   */
  @IsOptional()
  @IsIn(['ready_to_ship', 'made_to_order'])
  fulfilment?: 'ready_to_ship' | 'made_to_order';

  /** Only listings the maker will personalise (`Product.isPersonalisable`). */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @BooleanField()
  personalisable?: boolean;

  /**
   * Return the kitchens that CANNOT reach this buyer too, marked rather
   * than dropped (`Product.deliverable: false`).
   *
   * Without it `lat`/`lng` silently delete every out-of-range listing, so
   * a buyer who shares their location cannot tell a small catalogue from a
   * filtered one — and neither can we. On production that is not
   * hypothetical: a Chandigarh buyer sees 5 of the 11 live food kitchens,
   * and the two biggest (35 and 27 listings, in Rupnagar and Mohali) are
   * simply absent with nothing saying why.
   *
   * Opt-in, because every other caller — `/snacks`, the meal plans, the
   * native app — is built on "a located request returns only what can
   * reach me", and flipping that by default would put undeliverable food
   * in front of buyers who never asked to see it. `@BooleanField()` is
   * mandatory here: the global pipe's `enableImplicitConversion` reads the
   * string "false" as `true` (see the decorator).
   */
  @IsOptional()
  @BooleanField()
  includeOutOfRange?: boolean;

  /**
   * Buyer coordinates. When both are supplied, only listings from kitchens
   * whose `deliveryRadiusKm` reaches the buyer are returned, and each item
   * carries the distance so the UI can say "4.6 km away".
   *
   * Optional on purpose: a visitor who declines the browser location prompt
   * and hasn't picked an area yet still gets the full catalogue rather than
   * an empty page (see `docs/PRD.md` — nothing is hidden behind a
   * permission the user refused).
   */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  /** Only items the HomeKrafter currently marks as available. Defaults to true for buyers. */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @BooleanField()
  availableOnly?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @IsOptional()
  @IsIn(['most-loved', 'price-asc', 'price-desc', 'nearest'])
  sort?: ProductSort;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  pageSize?: number;
}
