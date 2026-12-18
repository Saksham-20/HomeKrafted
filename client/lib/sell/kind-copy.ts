import { makesFood, SPECIALTY_GROUPS } from "@/lib/types";
import type { OrderItem, OrderStatus, Product, ProductKind, SellerSpecialty } from "@/lib/types";

export function makerCopy(specialties: SellerSpecialty[] = []) {
  const food = makesFood(specialties);
  const gifts = specialties.some((specialty) => SPECIALTY_GROUPS[1].values.includes(specialty));

  return {
    food,
    gifts,
    label: food && gifts ? "Food & gifts" : food ? "Homemade food" : gifts ? "Handcrafted gifts" : undefined,
    place: food && gifts ? "kitchen and workshop" : food ? "kitchen" : gifts ? "workshop" : "shop",
    products: food && gifts ? "food and gifts" : food ? "food" : gifts ? "gifts" : "products",
    listings: food && gifts ? "food and gift listings" : food ? "food listings" : gifts ? "gift listings" : "listings",
  };
}

export function listingKindLabel(kind?: ProductKind) {
  return kind === "food" ? "Food listing" : kind === "craft" ? "Gift listing" : "Listing";
}

/** Older seller order rows may only have product ids. Resolve those against the maker's catalogue. */
export function orderKind(
  items: readonly (OrderItem & { product?: Pick<Product, "kind"> | null })[],
  products: readonly Pick<Product, "id" | "kind">[] = [],
): ProductKind | undefined {
  const kinds = items.map((item) => item.hamperId
    ? "craft"
    : item.product?.kind ?? products.find((product) => product.id === item.productId)?.kind);
  return kinds.length > 0 && kinds.every((kind) => kind === kinds[0]) ? kinds[0] : undefined;
}

const ORDER_STATUS: Record<OrderStatus, string> = {
  "pending-payment": "Payment pending",
  placed: "Placed",
  confirmed: "Confirmed",
  packed: "Packed",
  shipped: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
  returned: "Returned",
};

export function makerOrderStatus(status: OrderStatus, kind?: ProductKind, campus = false) {
  if (status === "confirmed") return kind === "food" ? "Preparing food" : kind === "craft" ? "Making or packing gifts" : ORDER_STATUS[status];
  if (status === "packed") return kind === "food" ? "Ready for delivery" : kind === "craft" && !campus ? "Ready to ship" : ORDER_STATUS[status];
  if (status === "shipped" && !campus) return kind === "food" ? "Out for delivery" : kind === "craft" ? "Shipped" : ORDER_STATUS[status];
  return ORDER_STATUS[status];
}

export function makerOrderAction(next: OrderStatus, kind?: ProductKind, campus = false) {
  if (next === "confirmed") return kind === "food" ? "Accept and start preparing" : kind === "craft" ? "Accept gift order" : "Accept order";
  if (next === "packed") return kind === "food" ? "Mark food ready for delivery" : kind === "craft" ? "Mark gifts packed" : "Mark as packed";
  if (next === "shipped" && !campus) return kind === "food" ? "Mark out for delivery" : kind === "craft" ? "Mark gift shipped" : "Mark on the way";
  return `Mark as ${ORDER_STATUS[next].toLowerCase()}`;
}
