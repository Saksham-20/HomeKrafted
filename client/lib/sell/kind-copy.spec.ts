import type { OrderItem, Product } from "@/lib/types";
import { makerCopy, makerOrderStatus, orderKind } from "./kind-copy";

const line = (productId: string): OrderItem => ({
  id: productId, productId, name: productId, quantity: 1, price: 100, addressId: "address", giftWrap: false,
});
const products: Pick<Product, "id" | "kind">[] = [
  { id: "dish", kind: "food" },
  { id: "candle", kind: "craft" },
];

describe("kind-specific maker copy", () => {
  it("identifies maker specialties including businesses that do both", () => {
    expect(makerCopy(["bakery"]).products).toBe("food");
    expect(makerCopy(["candles"]).products).toBe("gifts");
    expect(makerCopy(["bakery", "candles"]).products).toBe("food and gifts");
    expect(makerCopy().label).toBeUndefined();
  });

  it("identifies food and gift orders using existing catalogue records", () => {
    expect(orderKind([line("dish")], products)).toBe("food");
    expect(orderKind([line("candle"), { ...line("dish"), hamperId: "hamper" }], products)).toBe("craft");
  });

  it("keeps language neutral for mixed orders and unresolved older lines", () => {
    const mixed = orderKind([line("dish"), line("candle")], products);
    expect(mixed).toBeUndefined();
    expect(orderKind([line("dish"), line("removed")], products)).toBeUndefined();
    expect(makerOrderStatus("shipped", mixed)).toBe("On the way");
  });

  it("keeps campus gift orders on the campus handover wording", () => {
    expect(makerOrderStatus("packed", "craft")).toBe("Ready to ship");
    expect(makerOrderStatus("packed", "craft", true)).toBe("Packed");
  });
});
