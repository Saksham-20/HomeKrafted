import { AccountDeletionService } from '../../src/users/account-deletion.service';

/** `DELETE /users/me` (2026-12-13). */
function serviceWith(state: {
  role?: string;
  seller?: boolean;
  balance?: number;
  openOrders?: number;
  plans?: number;
  deletedAt?: Date | null;
}) {
  const tx = {
    address: {
      findMany: jest.fn().mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
    },
    cartItem: { deleteMany: jest.fn() },
    orderItem: { findMany: jest.fn().mockResolvedValue([{ addressId: 'a1' }]) },
    orderShipment: { findMany: jest.fn().mockResolvedValue([]) },
    order: { findMany: jest.fn().mockResolvedValue([]) },
    laundryBooking: { findMany: jest.fn().mockResolvedValue([]) },
    mealSubscription: { findMany: jest.fn().mockResolvedValue([]) },
    consignment: { findMany: jest.fn().mockResolvedValue([]) },
    deliveryJob: { findMany: jest.fn().mockResolvedValue([]) },
    hamper: { findMany: jest.fn().mockResolvedValue([]) },
    wishlistItem: { deleteMany: jest.fn() },
    vendorFollow: { deleteMany: jest.fn() },
    notification: { deleteMany: jest.fn() },
    notificationPreference: { deleteMany: jest.fn() },
    refreshToken: { deleteMany: jest.fn() },
    passwordResetToken: { deleteMany: jest.fn() },
    socialAccount: { deleteMany: jest.fn() },
    user: { update: jest.fn() },
  };
  const prisma = {
    user: {
      findUnique: jest.fn().mockResolvedValue({
        role: state.role ?? 'consumer',
        deletedAt: state.deletedAt ?? null,
        wallet: { balance: state.balance ?? 0 },
        seller: state.seller ? { id: 's1' } : null,
      }),
    },
    order: { count: jest.fn().mockResolvedValue(state.openOrders ?? 0) },
    mealSubscription: { count: jest.fn().mockResolvedValue(state.plans ?? 0) },
    $transaction: jest.fn().mockImplementation((fn: (t: unknown) => unknown) => fn(tx)),
  };
  return { service: new AccountDeletionService(prisma as never), tx, prisma };
}

const blockedWith = (text: string) =>
  expect.objectContaining({ response: { code: 'ACCOUNT_DELETION_BLOCKED', message: expect.stringContaining(text) } });

describe('AccountDeletionService', () => {
  it('scrubs the person and keeps the records', async () => {
    const { service, tx } = serviceWith({});
    await service.deleteOwnAccount('u1');

    expect(tx.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: expect.objectContaining({
        name: 'Deleted account',
        email: null,
        phone: null,
        passwordHash: null,
        referralCode: 'deleted-u1',
        deletedAt: expect.any(Date),
      }),
    });
    // a1 is on an order, so it is kept (archived); a2 is not, so it goes.
    expect(tx.address.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', id: { notIn: ['a1'] } } });
    expect(tx.address.updateMany).toHaveBeenCalled();
    expect(tx.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    expect(tx.socialAccount.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
  });

  it.each([
    [{ openOrders: 1 }, 'order that is not finished'],
    [{ plans: 1 }, 'meal plan running'],
    [{ balance: 250 }, 'wallet still has ₹250'],
    [{ role: 'admin' }, 'closed by our team'],
    [{ seller: true }, 'closed by our team'],
  ])('refuses while something is owed: %o', async (state, text) => {
    const { service, tx } = serviceWith(state);
    await expect(service.deleteOwnAccount('u1')).rejects.toEqual(blockedWith(text));
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('a deleted account cannot be deleted again', async () => {
    const { service } = serviceWith({ deletedAt: new Date() });
    await expect(service.deleteOwnAccount('u1')).rejects.toThrow('Account not found');
  });
});
