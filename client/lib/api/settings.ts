import { http, isMockMode } from "./http";
import { mockFoodOrdersOpen } from "@/lib/food-launch";
import { DEFAULT_DELIVERY_RULE, type DeliveryRule } from "@/lib/cart/pricing";
import type { HomeContent } from "@/lib/home-content";
import { parseMakerOfTheWeek, type MakerOfTheWeek } from "@/lib/maker-of-week";

export interface PublicSettings extends DeliveryRule {
  /** Off = homemade food is "coming soon": browsable, not buyable (`lib/food-launch.ts`). */
  foodOrdersOpen: boolean;
  /**
   * Same-day express for a scheduled-delivery basket, ₹ (2026-11-29). **0 =
   * not offered** — the default, and what an older server's silence means.
   */
  expressDeliveryFee: number;
  /**
   * Gift wrap, ₹ per item (2026-12-13), the maker's money. **0 = not
   * offered.** An older server says nothing; that reads as 0, so no page
   * promises wrap the server would not charge for.
   */
  giftWrapFee: number;
  /** The admin's home-page wording (2026-12-13); `{}` = the season's defaults (`lib/home-content.ts`). */
  homeContent: HomeContent;
  /** "Maker of the week" (2026-12-13), or `null` when nobody is picked. */
  makerOfTheWeek: MakerOfTheWeek | null;
}

/** Mock mode offers express so it can be tried; the server default is off. */
const MOCK_EXPRESS_FEE = 149;

/**
 * `GET /settings/public` — the platform settings a signed-out visitor may
 * know. Throws on failure rather than guessing: a caller that cannot tell
 * shows nothing extra, and the server still refuses what it refuses.
 */
export async function getPublicSettings(): Promise<PublicSettings> {
  if (isMockMode()) {
    return {
      foodOrdersOpen: mockFoodOrdersOpen(process.env.NEXT_PUBLIC_FOOD_ORDERS_OPEN),
      ...DEFAULT_DELIVERY_RULE,
      expressDeliveryFee: MOCK_EXPRESS_FEE,
      giftWrapFee: 40,
      homeContent: {},
      makerOfTheWeek: null,
    };
  }
  const settings = await http.get<Partial<PublicSettings>>("/settings/public", { auth: false });
  // An older server answers `{}`; absence has always meant food is on sale.
  return {
    foodOrdersOpen: settings.foodOrdersOpen !== false,
    deliveryFee: typeof settings.deliveryFee === "number" ? settings.deliveryFee : DEFAULT_DELIVERY_RULE.deliveryFee,
    freeDeliveryThreshold:
      typeof settings.freeDeliveryThreshold === "number"
        ? settings.freeDeliveryThreshold
        : DEFAULT_DELIVERY_RULE.freeDeliveryThreshold,
    expressDeliveryFee: typeof settings.expressDeliveryFee === "number" ? settings.expressDeliveryFee : 0,
    giftWrapFee: typeof settings.giftWrapFee === "number" ? settings.giftWrapFee : 0,
    homeContent: settings.homeContent && typeof settings.homeContent === "object" ? settings.homeContent : {},
    makerOfTheWeek: parseMakerOfTheWeek(settings.makerOfTheWeek),
  };
}
