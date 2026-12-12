import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Orders still moving — a deletion would leave nobody to deliver them to. */
const OPEN_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.pending_payment,
  OrderStatus.placed,
  OrderStatus.confirmed,
  OrderStatus.packed,
  OrderStatus.shipped,
];

export const ACCOUNT_DELETION_BLOCKED = 'ACCOUNT_DELETION_BLOCKED';

function blocked(message: string): ConflictException {
  return new ConflictException({ code: ACCOUNT_DELETION_BLOCKED, message });
}

/**
 * A shopper deletes their own account (2026-12-13; the App Store and Play
 * both require it in-app).
 *
 * **What goes:** name, email, phone, password, photo, every sign-in link and
 * session, the basket, wishlist, follows, notifications, and every saved
 * address no order points at. **What stays:** orders, wallet entries and
 * reviews, because they are other people's records too (a maker's sale, a
 * tax record) — they now point at "Deleted account". The `User` row stays
 * for the same reason, with `deletedAt` set; `JwtAuthGuard` refuses it.
 *
 * **Refused, not forced,** while anything is still owed either way: an order
 * on its way, a running meal plan, or money in the wallet (there is no
 * self-serve withdrawal, so support refunds it first). HomeKrafter, rider and
 * team accounts are closed by an admin — they carry payouts and duties a
 * button cannot settle (see `RiderDeletionService` for the rider version).
 */
@Injectable()
export class AccountDeletionService {
  constructor(private readonly prisma: PrismaService) {}

  async deleteOwnAccount(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, deletedAt: true, wallet: { select: { balance: true } }, seller: { select: { id: true } } },
    });
    if (!user || user.deletedAt) throw new NotFoundException('Account not found');

    if (user.role !== 'consumer' || user.seller) {
      throw blocked('HomeKrafter and team accounts are closed by our team. Write to us from Get help and we will do it.');
    }

    const [openOrders, runningPlans] = await Promise.all([
      this.prisma.order.count({ where: { userId, status: { in: OPEN_ORDER_STATUSES }, abandonedAt: null } }),
      this.prisma.mealSubscription.count({ where: { userId, status: { in: ['active', 'paused'] } } }),
    ]);
    if (openOrders > 0) {
      throw blocked('You have an order that is not finished yet. Once it is delivered or cancelled, you can delete your account.');
    }
    if (runningPlans > 0) {
      throw blocked('You have a meal plan running. Cancel it first, then delete your account.');
    }
    const balance = Number(user.wallet?.balance ?? 0);
    if (balance > 0) {
      throw blocked(
        `Your wallet still has ₹${balance.toLocaleString('en-IN')}. Write to us from Get help and we will refund it, then you can delete your account.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const addresses = await tx.address.findMany({ where: { userId }, select: { id: true } });
      const ids = addresses.map((a) => a.id);

      await tx.cartItem.deleteMany({ where: { cart: { userId } } });
      const kept = await referencedAddressIds(tx, ids);
      await tx.address.deleteMany({ where: { userId, id: { notIn: [...kept] } } });
      await tx.address.updateMany({ where: { userId, archivedAt: null }, data: { archivedAt: new Date() } });

      await tx.wishlistItem.deleteMany({ where: { wishlist: { userId } } });
      await tx.vendorFollow.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
      await tx.socialAccount.deleteMany({ where: { userId } });

      await tx.user.update({
        where: { id: userId },
        data: {
          name: 'Deleted account',
          email: null,
          phone: null,
          passwordHash: null,
          avatarSrc: null,
          avatarPlaceholder: null,
          authProviders: [],
          // Unique and required; a code nobody can be handed, so no new
          // referral is ever credited to an account that is gone.
          referralCode: `deleted-${userId}`,
          deletedAt: new Date(),
        },
      });
    });
  }
}

/** Saved addresses an order, booking, plan or delivery still points at — those are records, not preferences. */
async function referencedAddressIds(tx: Prisma.TransactionClient, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const inIds = { in: ids };
  const rows = await Promise.all([
    tx.orderItem.findMany({ where: { addressId: inIds }, select: { addressId: true }, distinct: ['addressId'] }),
    tx.orderShipment.findMany({ where: { addressId: inIds }, select: { addressId: true }, distinct: ['addressId'] }),
    tx.order.findMany({
      where: { giftRecipientAddressId: inIds },
      select: { giftRecipientAddressId: true },
      distinct: ['giftRecipientAddressId'],
    }),
    tx.laundryBooking.findMany({ where: { addressId: inIds }, select: { addressId: true }, distinct: ['addressId'] }),
    tx.mealSubscription.findMany({ where: { addressId: inIds }, select: { addressId: true }, distinct: ['addressId'] }),
    tx.consignment.findMany({ where: { addressId: inIds }, select: { addressId: true }, distinct: ['addressId'] }),
    tx.deliveryJob.findMany({ where: { addressId: inIds }, select: { addressId: true }, distinct: ['addressId'] }),
    tx.hamper.findMany({
      where: { recipientAddressId: inIds },
      select: { recipientAddressId: true },
      distinct: ['recipientAddressId'],
    }),
  ]);
  const kept = new Set<string>();
  for (const list of rows) {
    for (const row of list as Record<string, string | null>[]) {
      for (const value of Object.values(row)) if (value) kept.add(value);
    }
  }
  return kept;
}
