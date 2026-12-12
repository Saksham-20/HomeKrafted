import { ConflictException } from '@nestjs/common';
import { OrderItem, Prisma, PrismaClient } from '@prisma/client';
import { assertSameMaker } from '../cart/one-maker-cart';
import { isPurchasable, unavailableReason } from '../catalog/moderation';

/**
 * The two places an order's lines move — back onto the shelf, and back
 * into a basket — shared by every path that does either.
 *
 * `cancelOrder` and `returnToCart` both put stock back, and `reorder` and
 * `returnToCart` both rebuild a cart from `OrderItem` rows. Each pair was
 * one copy of a loop away from disagreeing about what "put it back"
 * means, and the disagreement is always the expensive kind: a cancel that
 * restocks a line the return-to-cart does not sells a jar twice.
 */

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Stock went down when the order was created — whether or not it was ever
 * paid for — so it comes back regardless of payment state. Only lines
 * with a `sku` ever decremented anything (a hamper line never did).
 */
export async function restockOrderLines(
  tx: Prisma.TransactionClient,
  items: Pick<OrderItem, 'sku' | 'quantity'>[],
): Promise<void> {
  for (const item of items) {
    if (!item.sku) continue;
    await tx.weightOption.updateMany({
      where: { sku: item.sku },
      data: { stock: { increment: item.quantity } },
    });
  }
}

export type OrderLineForCart = Pick<
  OrderItem,
  'productId' | 'sku' | 'hamperId' | 'name' | 'quantity' | 'giftWrap' | 'addressId' | 'personalisation'
>;

export interface CartRestoreResult {
  added: { name: string; quantity: number }[];
  skipped: { name: string; reason: string }[];
}

export interface CartRestoreOptions {
  /** Read once by the caller, so two lines cannot straddle the switch flipping mid-request. */
  foodOrdersOpen: boolean;
  /**
   * Rebuild the lines as the buyer had them — the return-to-cart mode.
   *
   * Without it (`reorder`) a line comes back as a bare product and
   * quantity: no gift wrap, no address, and a hamper is refused, which is
   * right for "buy this again next month" and wrong for "I have not paid
   * yet, put my basket back".
   */
  faithful?: {
    userId: string;
    /**
     * Copy each line's own address back. False when the order overwrote
     * every line's address at creation (a gift to a recipient, a campus
     * drop): the row then holds *that* address, and copying it back would
     * pin every line to it for whatever the buyer does next.
     */
    keepLineAddress: boolean;
  };
}

const OTHER_MAKER_REASON = 'From a different maker than what is already in your basket';

/**
 * Put an order's lines into `cartId`, line by line against **today's**
 * catalogue: each is added or skipped with a reason the screen can show.
 * Partial success is the expected outcome, not an error — adding three of
 * four things and naming the fourth is what the buyer wants, and a
 * rebuild that silently drops half the basket is worse than one that says
 * which half.
 *
 * `db` is a parameter (callers pass `this.prisma`, or the open
 * transaction) so the same loop serves `reorder`, which is not
 * transactional, and `returnToCart`, which must be — a crash between
 * "cancel the order" and "rebuild the basket" would otherwise leave a
 * cancelled order and an empty cart. The call order against `db` is
 * pinned by `reorder-one-maker.spec.ts`.
 *
 * Skip rules, in order: no longer sold · not purchasable (moderation) ·
 * food while food is closed · maker paused it today · that size is gone ·
 * a different maker is already in the basket · not enough stock.
 */
export async function restoreOrderLinesToCart(
  db: Db,
  cartId: string,
  items: OrderLineForCart[],
  options: CartRestoreOptions,
): Promise<CartRestoreResult> {
  const { foodOrdersOpen, faithful } = options;
  const added: CartRestoreResult['added'] = [];
  const skipped: CartRestoreResult['skipped'] = [];

  // The addresses a line may keep, checked once: it is FK-valid whatever
  // happened to it since, but a buyer may have deleted it (an archive, not
  // a removal), and `POST /orders` refuses an archived one — so carrying it
  // back would rebuild a basket that cannot be ordered until they notice.
  let keepableAddresses = new Set<string>();
  if (faithful?.keepLineAddress) {
    const wanted = [...new Set(items.map((i) => i.addressId).filter((id): id is string => !!id))];
    if (wanted.length > 0) {
      const rows = await db.address.findMany({
        where: { id: { in: wanted }, userId: faithful.userId, archivedAt: null },
        select: { id: true },
      });
      keepableAddresses = new Set(rows.map((r) => r.id));
    }
  }
  const lineAddress = (item: OrderLineForCart): string | null =>
    faithful?.keepLineAddress && item.addressId && keepableAddresses.has(item.addressId) ? item.addressId : null;

  for (const item of items) {
    if (!item.productId || !item.sku) {
      if (faithful && item.hamperId) {
        await restoreHamperLine(db, cartId, item, {
          foodOrdersOpen,
          userId: faithful.userId,
          addressId: lineAddress(item),
          added,
          skipped,
        });
        continue;
      }
      // A hamper line, on a plain reorder. The builder is behind
      // `FEATURES.hamperBuilder` and a hamper is a composed thing, not a
      // SKU — rebuilding one belongs to the builder, not here.
      skipped.push({ name: item.name, reason: "Hampers can't be reordered — build a new one" });
      continue;
    }

    const product = await db.product.findUnique({
      where: { id: item.productId },
      include: { weightOptions: true },
    });
    if (!product) {
      skipped.push({ name: item.name, reason: 'No longer sold' });
      continue;
    }
    // Allowlist — `=== 'hidden'` before M22, which would have let a
    // reorder pull a pending or rejected listing straight into a cart,
    // past every browse filter.
    if (!isPurchasable(product.moderationStatus)) {
      skipped.push({ name: product.name, reason: unavailableReason(product.moderationStatus) });
      continue;
    }
    if (product.kind === 'food' && !foodOrdersOpen) {
      skipped.push({ name: product.name, reason: 'Food orders are coming soon' });
      continue;
    }
    if (!product.isAvailable) {
      skipped.push({ name: product.name, reason: "The HomeKrafter isn't making this today" });
      continue;
    }

    const weight = product.weightOptions.find((w) => w.sku === item.sku);
    if (!weight) {
      skipped.push({ name: product.name, reason: 'That size is no longer offered' });
      continue;
    }

    // One basket, one maker (`one-maker-cart.ts`) — a rebuild is another
    // write path into the same cart, so without this it could silently
    // assemble a basket spanning two vendors, which a fresh
    // `POST /cart/items` call could never do. Skipped like every other
    // reason above rather than failing the whole rebuild.
    try {
      await assertSameMaker(db, cartId, product.vendorId);
    } catch (err) {
      if (err instanceof ConflictException) {
        skipped.push({ name: product.name, reason: OTHER_MAKER_REASON });
        continue;
      }
      throw err;
    }

    // Same product, size and personalisation — the cart's own line identity (G4).
    const existing = await db.cartItem.findFirst({
      where: { cartId, productId: product.id, sku: item.sku, personalisation: item.personalisation ?? null },
    });
    const wanted = (existing?.quantity ?? 0) + item.quantity;
    if (wanted > weight.stock) {
      skipped.push({
        name: product.name,
        reason: weight.stock === 0 ? 'Out of stock' : `Only ${weight.stock} left`,
      });
      continue;
    }

    if (existing) {
      // A line already in the basket keeps its own wrap and address — the
      // buyer's most recent choice, and one row cannot hold two.
      await db.cartItem.update({ where: { id: existing.id }, data: { quantity: wanted } });
    } else {
      await db.cartItem.create({
        data: {
          cartId,
          productId: product.id,
          sku: item.sku,
          quantity: item.quantity,
          // The words are part of what was bought, so they come back on any restore.
          personalisation: item.personalisation ?? null,
          ...(faithful ? { giftWrap: item.giftWrap, addressId: lineAddress(item) } : {}),
        },
      });
    }
    added.push({ name: product.name, quantity: item.quantity });
  }

  return { added, skipped };
}

/**
 * A hamper line, restored exactly as it was: the same `Hamper` row (it
 * survives the order — `removeItem`'s own note says so) back under a new
 * `CartItem`. Only `returnToCart` gets here; a plain reorder still refuses
 * hampers.
 *
 * The hamper is a `Product` in all but name, so every gate a product has
 * applies to each thing inside it — purchasable, not paused, not food
 * while food is closed, and the one-maker rule against whatever the
 * basket already holds. Stock is not re-checked: a hamper line never
 * decremented any (`OrdersService.create` only touches lines with a
 * `sku`), so there is nothing to have restored.
 */
async function restoreHamperLine(
  db: Db,
  cartId: string,
  item: OrderLineForCart,
  ctx: {
    foodOrdersOpen: boolean;
    userId: string;
    addressId: string | null;
    added: CartRestoreResult['added'];
    skipped: CartRestoreResult['skipped'];
  },
): Promise<void> {
  const { added, skipped } = ctx;
  const hamper = await db.hamper.findUnique({
    where: { id: item.hamperId! },
    include: {
      items: {
        include: {
          product: { select: { name: true, kind: true, moderationStatus: true, isAvailable: true, vendorId: true } },
        },
      },
    },
  });
  if (!hamper || hamper.userId !== ctx.userId || hamper.items.length === 0) {
    skipped.push({ name: item.name, reason: 'No longer available' });
    return;
  }

  for (const { product } of hamper.items) {
    if (!isPurchasable(product.moderationStatus)) {
      skipped.push({ name: item.name, reason: unavailableReason(product.moderationStatus) });
      return;
    }
    if (product.kind === 'food' && !ctx.foodOrdersOpen) {
      skipped.push({ name: item.name, reason: 'Food orders are coming soon' });
      return;
    }
    if (!product.isAvailable) {
      skipped.push({ name: item.name, reason: "The HomeKrafter isn't making this today" });
      return;
    }
  }

  try {
    for (const vendorId of new Set(hamper.items.map((i) => i.product.vendorId))) {
      await assertSameMaker(db, cartId, vendorId);
    }
  } catch (err) {
    if (err instanceof ConflictException) {
      skipped.push({ name: item.name, reason: OTHER_MAKER_REASON });
      return;
    }
    throw err;
  }

  const existing = await db.cartItem.findFirst({ where: { cartId, hamperId: hamper.id } });
  if (existing) {
    await db.cartItem.update({ where: { id: existing.id }, data: { quantity: existing.quantity + item.quantity } });
  } else {
    await db.cartItem.create({
      data: { cartId, hamperId: hamper.id, quantity: item.quantity, giftWrap: item.giftWrap, addressId: ctx.addressId },
    });
  }
  added.push({ name: item.name, quantity: item.quantity });
}
