import { createHmac } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { PaymentsService } from '../../src/payments/payments.service';
import { RazorpayClient } from '../../src/payments/razorpay.client';
import {
  API_PREFIX,
  Actor,
  Harness,
  auth,
  createActor,
  createAddress,
  createCategory,
  createHarness,
  createKitchen,
  createOrder,
  createProduct,
  resetDatabase,
} from './harness';

/**
 * Taking an unpaid order back into the basket (2026-09-19).
 *
 * Every order is written at `pending-payment` before it is paid and the
 * cart is emptied in the same transaction, so a buyer who closes the
 * payment sheet has an order and no basket.
 * `POST /orders/:id/return-to-cart` cancels it, puts the stock back and
 * rebuilds the basket from the order's lines, in one transaction.
 *
 * The rules that make it safe are all about **who wins when a payment and
 * the return arrive together**, and none of them can be seen with a mocked
 * Prisma: the order row lock is what serialises them, so this runs against
 * real Postgres. Expected values are reasoned from the contract, never
 * recorded from a run (docs/TESTS.md).
 */
describe('return to cart', () => {
  let h: Harness;
  let buyer: Actor;
  let addressId: string;
  let kitchen: Awaited<ReturnType<typeof createKitchen>>;
  let productId: string;
  let sku: string;
  let categoryId: string;

  const KEY_SECRET = 'e2e_real_key_secret';
  const PRICE = 250;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  /**
   * Notification delivery is fire-and-forget, so a test can end with an
   * `INSERT` into `Notification` still in flight while the next one
   * truncates underneath it — see `order-notifications.e2e-spec.ts`.
   */
  afterEach(async () => {
    jest.restoreAllMocks();
    await new Promise((resolve) => setTimeout(resolve, 300));
  });

  beforeEach(async () => {
    await resetDatabase(h);
    buyer = await createActor(h);
    addressId = (await createAddress(h, buyer.userId)).id;
    kitchen = await createKitchen(h);
    const category = await createCategory(h);
    categoryId = category.id;
    // `craft`: food is gated by `foodOrdersOpen`, which one test flips on purpose.
    const product = await createProduct(h, kitchen.vendor.id, category.id, { price: PRICE, kind: 'craft' });
    productId = product.id;
    sku = product.defaultWeightSku as string;
    await fundWallet(buyer, 100_000);
  });

  // ---------------------------------------------------------------------
  // Fixtures
  // ---------------------------------------------------------------------

  const fundWallet = (actor: Actor, balance: number) =>
    h.prisma.wallet.upsert({
      where: { userId: actor.userId },
      create: { userId: actor.userId, balance },
      update: { balance },
    });

  const walletOf = (actor: Actor) => h.prisma.wallet.findUniqueOrThrow({ where: { userId: actor.userId } });
  const ledgerOf = async (actor: Actor) =>
    h.prisma.walletTransaction.findMany({ where: { walletId: (await walletOf(actor)).id }, orderBy: { createdAt: 'asc' } });
  const stockOf = async (forSku = sku) => (await h.prisma.weightOption.findUniqueOrThrow({ where: { sku: forSku } })).stock;
  const orderRow = (id: string) => h.prisma.order.findUniqueOrThrow({ where: { id } });
  const cartLines = async (actor: Actor = buyer) => {
    const cart = await h.prisma.cart.findUnique({ where: { userId: actor.userId } });
    return cart ? h.prisma.cartItem.findMany({ where: { cartId: cart.id }, orderBy: { id: 'asc' } }) : [];
  };

  async function fillCart(quantity = 2, opts: { giftWrap?: boolean; forProductId?: string; forSku?: string; actor?: Actor } = {}) {
    const actor = opts.actor ?? buyer;
    const cart = await h.prisma.cart.upsert({ where: { userId: actor.userId }, create: { userId: actor.userId }, update: {} });
    return h.prisma.cartItem.create({
      data: {
        cartId: cart.id,
        productId: opts.forProductId ?? productId,
        sku: opts.forSku ?? sku,
        quantity,
        giftWrap: opts.giftWrap ?? true,
        addressId,
      },
    });
  }

  /** Placed through the real endpoint — the only way the lines carry real SKUs. */
  async function placeOrder(paymentMethod: 'wallet' | 'razorpay' | 'cod' = 'wallet', extra: Record<string, unknown> = {}) {
    const res = await h
      .api()
      .post(`${API_PREFIX}/orders`)
      .set(auth(buyer))
      .send({ defaultAddressId: addressId, paymentMethod, shipments: [], ...extra });
    if (res.status !== 201) throw new Error(`placing the order failed: ${res.status} ${JSON.stringify(res.body)}`);
    return res.body as { id: string; orderNumber: string; total: number };
  }

  /** A basket, an order for it, and — for card orders — the open Razorpay order the checkout sheet would hold. */
  async function pendingOrder(paymentMethod: 'wallet' | 'razorpay' = 'wallet', opts: { quantity?: number; giftWrap?: boolean } = {}) {
    await fillCart(opts.quantity ?? 2, { giftWrap: opts.giftWrap });
    const order = await placeOrder(paymentMethod);
    let razorpayOrderId: string | undefined;
    if (paymentMethod === 'razorpay') {
      // Written directly, not through `POST /payments/razorpay/order`: the
      // in-flight tests below need real-looking keys, and with those set
      // that endpoint would call Razorpay's real API.
      razorpayOrderId = `order_e2e_${order.id.slice(-8)}`;
      await h.prisma.razorpayOrder.create({
        data: { razorpayOrderId, purpose: 'order', amount: order.total, userId: buyer.userId, orderId: order.id, status: 'created' },
      });
    }
    return { order, razorpayOrderId };
  }

  const returnToCart = (id: string, actor: Actor = buyer, key?: string) => {
    const req = h.api().post(`${API_PREFIX}/orders/${id}/return-to-cart`).set(auth(actor));
    return key ? req.set('Idempotency-Key', key) : req;
  };

  /** Real-looking keys, so the server treats Razorpay as configured. `afterEach` restores the spy. */
  function razorpayIsConfigured() {
    const config = h.app.get(ConfigService);
    const original = config.get.bind(config) as (key: string, opts?: unknown) => unknown;
    jest.spyOn(config, 'get').mockImplementation(((key: string, opts?: unknown) => {
      if (key === 'razorpay.keyId') return 'rzp_test_e2e_real';
      if (key === 'razorpay.keySecret') return KEY_SECRET;
      return original(key, opts);
    }) as never);
  }

  /** A bare status is an attempt made 30 seconds ago; `ageSecs` says how long ago otherwise. */
  const stubRazorpayOrderPayments = (payments: (string | { status: string; ageSecs: number })[] | Error) =>
    jest.spyOn(h.app.get(RazorpayClient), 'fetchOrderPayments').mockImplementation(async () => {
      if (payments instanceof Error) throw payments;
      return {
        entity: 'collection',
        count: payments.length,
        items: payments.map((payment, i) => {
          const { status, ageSecs } = typeof payment === 'string' ? { status: payment, ageSecs: 30 } : payment;
          return {
            id: `pay_${i}`,
            order_id: 'order_x',
            amount: 1,
            currency: 'INR',
            status,
            created_at: Math.floor(Date.now() / 1000) - ageSecs,
          };
        }),
      };
    });

  /** The captured-payment webhook, driven through the service (the harness app has no raw body). */
  async function captureViaWebhook(razorpayOrderId: string, paymentId: string) {
    const body = Buffer.from(
      JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId, order_id: razorpayOrderId } } } }),
    );
    const signature = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET as string).update(body).digest('hex');
    return h.app.get(PaymentsService).handleWebhook(body, signature);
  }

  /** The browser's `verify` call, with Razorpay's read-back stubbed to say `status`. */
  function verify(razorpayOrderId: string, paymentId: string, amountRupees: number, status = 'captured') {
    jest.spyOn(h.app.get(RazorpayClient), 'fetchPayment').mockResolvedValue({
      id: paymentId,
      order_id: razorpayOrderId,
      amount: Math.round(amountRupees * 100),
      currency: 'INR',
      status,
    });
    const signature = createHmac('sha256', KEY_SECRET).update(`${razorpayOrderId}|${paymentId}`).digest('hex');
    return h
      .api()
      .post(`${API_PREFIX}/payments/razorpay/verify`)
      .set(auth(buyer))
      .send({ razorpay_order_id: razorpayOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature });
  }

  const notificationsFor = (userId: string) =>
    h.prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });

  async function waitForNotification(userId: string, match: RegExp) {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const rows = await notificationsFor(userId);
      if (rows.some((n) => match.test(n.title))) return rows;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Timed out waiting for a notification matching ${match} for ${userId}`);
  }

  // ---------------------------------------------------------------------
  // The happy path
  // ---------------------------------------------------------------------

  describe('a pending order goes back into the basket', () => {
    it('cancels it, restores the stock and rebuilds the basket exactly, then reports what it restored', async () => {
      await fillCart(2, { giftWrap: true });
      const order = await placeOrder('wallet');
      // Placing took the stock and emptied the basket — the state this exists for.
      expect(await stockOf()).toBe(98);
      expect(await cartLines()).toHaveLength(0);

      const res = await returnToCart(order.id).expect(200);

      expect(res.body).toEqual({
        orderId: order.id,
        orderNumber: order.orderNumber,
        restored: [{ name: 'Mango thokku pickle', quantity: 2 }],
        skipped: [],
      });

      expect(await stockOf()).toBe(100);

      const row = await orderRow(order.id);
      expect(row.status).toBe('cancelled');
      expect(row.cancelledAt).toBeInstanceOf(Date);
      expect(row.abandonedAt).toBeInstanceOf(Date);
      // Never paid, so there is nothing to have refunded.
      expect(row.refundStatus).toBe('none');

      const lines = await cartLines();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ productId, sku, quantity: 2, giftWrap: true, addressId });

      // No money moved either way.
      expect(Number((await walletOf(buyer)).balance)).toBe(100_000);
      expect(await ledgerOf(buyer)).toHaveLength(0);
    });

    it('closes the open Razorpay order, so a late payment on it is recognisable afterwards', async () => {
      const { order, razorpayOrderId } = await pendingOrder('razorpay');

      await returnToCart(order.id).expect(200);

      const rp = await h.prisma.razorpayOrder.findUniqueOrThrow({ where: { razorpayOrderId: razorpayOrderId! } });
      expect(rp.status).toBe('failed');
    });

    it('rebuilds a hamper line too — the same Hamper, wrap and address', async () => {
      const box = await h.prisma.hamperBox.create({ data: { name: 'Classic Box', maxItems: 5, price: 150, itemsLabel: 'items' } });
      const hamper = await h.prisma.hamper.create({ data: { userId: buyer.userId, boxId: box.id } });
      await h.prisma.hamperItem.create({ data: { hamperId: hamper.id, productId, quantity: 1 } });
      const cart = await h.prisma.cart.create({ data: { userId: buyer.userId } });
      await h.prisma.cartItem.create({
        data: { cartId: cart.id, hamperId: hamper.id, quantity: 1, giftWrap: true, addressId },
      });
      const order = await placeOrder('wallet');

      const res = await returnToCart(order.id).expect(200);

      expect(res.body.skipped).toEqual([]);
      const lines = await cartLines();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ hamperId: hamper.id, productId: null, quantity: 1, giftWrap: true, addressId });
    });

    it('merges into what the basket already holds, under the same skip rules as a reorder', async () => {
      await fillCart(2);
      const order = await placeOrder('wallet');
      // The buyer put one of the same thing back in the meantime.
      await fillCart(1, { giftWrap: false });

      const res = await returnToCart(order.id).expect(200);

      expect(res.body.restored).toEqual([{ name: 'Mango thokku pickle', quantity: 2 }]);
      const lines = await cartLines();
      expect(lines).toHaveLength(1);
      expect(lines[0].quantity).toBe(3);
      // The line already in the basket keeps its own choice — one row cannot hold two.
      expect(lines[0].giftWrap).toBe(false);
    });

    it('does not pin the basket to an address the order overwrote — a gift to a recipient', async () => {
      const recipient = await h.prisma.address.create({
        data: {
          userId: buyer.userId, label: 'Mum', recipientName: 'Mum', phone: '9000000001',
          line1: 'Flat 4', city: 'Mohali', state: 'Punjab', pincode: '160055',
        },
      });
      await fillCart(1);
      const order = await placeOrder('wallet', { gift: { recipientName: 'Mum', recipientAddressId: recipient.id, message: 'Happy birthday' } });

      await returnToCart(order.id).expect(200);

      const lines = await cartLines();
      expect(lines).toHaveLength(1);
      // The order's own line held the recipient's address; the basket must not.
      expect(lines[0].addressId).toBeNull();
      expect(lines[0].giftWrap).toBe(true);
    });

    it('messages nobody: the maker never heard of an unpaid order, and the buyer asked for this', async () => {
      const { order } = await pendingOrder('wallet');

      await returnToCart(order.id).expect(200);

      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(await notificationsFor(kitchen.seller.userId)).toHaveLength(0);
      const buyerRows = await notificationsFor(buyer.userId);
      // The buyer was told "we've got order X" at checkout, and that is all.
      expect(buyerRows.some((n) => /cancel/i.test(n.title))).toBe(false);
    });

    it('is idempotent under a key: a retried request replays the result', async () => {
      const { order } = await pendingOrder('wallet');

      const first = await returnToCart(order.id, buyer, 'rtc-1').expect(200);
      const second = await returnToCart(order.id, buyer, 'rtc-1').expect(200);

      expect(second.body).toEqual(first.body);
      // Restored once, not twice.
      expect(await stockOf()).toBe(100);
      expect((await cartLines())[0].quantity).toBe(2);

      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(await notificationsFor(kitchen.seller.userId)).toHaveLength(0);
    });

    it('lets the buyer place the order again afterwards', async () => {
      const { order } = await pendingOrder('wallet');
      await returnToCart(order.id).expect(200);

      // A fresh order from the rebuilt basket — the point of the whole thing.
      const again = await placeOrder('wallet');

      expect(again.id).not.toBe(order.id);
      expect(await stockOf()).toBe(98);
    });
  });

  // ---------------------------------------------------------------------
  // Refusals
  // ---------------------------------------------------------------------

  describe('what it refuses', () => {
    it('404s for a stranger, and changes nothing', async () => {
      const { order } = await pendingOrder('wallet');
      const stranger = await createActor(h);

      await returnToCart(order.id, stranger).expect(404);

      expect((await orderRow(order.id)).status).toBe('pending_payment');
      expect(await stockOf()).toBe(98);
    });

    it('404s for an order that does not exist', async () => {
      await returnToCart('cnope').expect(404);
    });

    it('409 ORDER_NOT_PENDING for an order that is already paid, and touches nothing', async () => {
      const { order } = await pendingOrder('wallet');
      await h.api().post(`${API_PREFIX}/orders/${order.id}/pay`).set(auth(buyer)).expect(201);

      const res = await returnToCart(order.id).expect(409);

      expect(res.body.error.code).toBe('ORDER_NOT_PENDING');
      expect(res.body.error.message).toMatch(/already been paid for/i);
      expect((await orderRow(order.id)).status).toBe('placed');
      expect((await orderRow(order.id)).abandonedAt).toBeNull();
      expect(await stockOf()).toBe(98);
      expect(await cartLines()).toHaveLength(0);
    });

    it('409 ORDER_NOT_PENDING for an order that is already cancelled — a second call without a key', async () => {
      const { order } = await pendingOrder('wallet');
      await returnToCart(order.id).expect(200);

      const res = await returnToCart(order.id).expect(409);

      expect(res.body.error.code).toBe('ORDER_NOT_PENDING');
      expect(res.body.error.message).toMatch(/already been cancelled/i);
      // Not restored a second time.
      expect(await stockOf()).toBe(100);
      expect((await cartLines())[0].quantity).toBe(2);
    });

    it('409 ORDER_NOT_PENDING for an order the buyer cancelled the ordinary way', async () => {
      const { order } = await pendingOrder('wallet');
      await h.api().post(`${API_PREFIX}/orders/${order.id}/cancel`).set(auth(buyer)).send({}).expect(201);

      const res = await returnToCart(order.id).expect(409);

      expect(res.body.error.code).toBe('ORDER_NOT_PENDING');
      // The plain cancel is not an abandonment: it stays a counted cancellation.
      expect((await orderRow(order.id)).abandonedAt).toBeNull();
    });

    it('400 RETURN_TO_CART_UNSUPPORTED for pay-on-delivery: it sits pending for ever by design', async () => {
      await fillCart(1);
      const order = await placeOrder('cod');

      const res = await returnToCart(order.id).expect(400);

      expect(res.body.error.code).toBe('RETURN_TO_CART_UNSUPPORTED');
      expect((await orderRow(order.id)).status).toBe('pending_payment');
      expect(await stockOf()).toBe(99);
    });
  });

  // ---------------------------------------------------------------------
  // A payment may already be on its way
  // ---------------------------------------------------------------------

  describe('a payment that may be going through', () => {
    it.each([['captured'], ['authorized']])('409 PAYMENT_IN_FLIGHT when Razorpay reports a %s payment, and nothing is touched', async (status) => {
      razorpayIsConfigured();
      const lookup = stubRazorpayOrderPayments([status]);
      const { order } = await pendingOrder('razorpay');

      const res = await returnToCart(order.id).expect(409);

      expect(res.body.error.code).toBe('PAYMENT_IN_FLIGHT');
      expect(lookup).toHaveBeenCalledTimes(1);
      expect((await orderRow(order.id)).status).toBe('pending_payment');
      expect(await stockOf()).toBe(98);
      expect(await cartLines()).toHaveLength(0);
    });

    it('409 PAYMENT_IN_FLIGHT for a payment still `created` — a UPI collect request waiting on the buyer\'s phone', async () => {
      razorpayIsConfigured();
      stubRazorpayOrderPayments(['created']);
      const { order } = await pendingOrder('razorpay');

      const res = await returnToCart(order.id).expect(409);

      // If it went ahead, approving on the phone a minute later would be a
      // late capture — the money in the wallet instead of the order.
      expect(res.body.error.code).toBe('PAYMENT_IN_FLIGHT');
      expect((await orderRow(order.id)).status).toBe('pending_payment');
      expect(await stockOf()).toBe(98);
      expect(await cartLines()).toHaveLength(0);
    });

    it('goes ahead when the only `created` attempt is old — nobody is going to approve it now', async () => {
      razorpayIsConfigured();
      stubRazorpayOrderPayments([{ status: 'created', ageSecs: 60 * 60 }]);
      const { order } = await pendingOrder('razorpay');

      await returnToCart(order.id).expect(200);

      expect((await orderRow(order.id)).abandonedAt).toBeInstanceOf(Date);
    });

    it('FAILS CLOSED: 409 PAYMENT_IN_FLIGHT when the Razorpay lookup itself throws', async () => {
      razorpayIsConfigured();
      stubRazorpayOrderPayments(new Error('Razorpay is down'));
      const { order } = await pendingOrder('razorpay');

      const res = await returnToCart(order.id).expect(409);

      expect(res.body.error.code).toBe('PAYMENT_IN_FLIGHT');
      expect((await orderRow(order.id)).status).toBe('pending_payment');
      expect(await stockOf()).toBe(98);
    });

    it('goes ahead when every attempt on the Razorpay order failed', async () => {
      razorpayIsConfigured();
      stubRazorpayOrderPayments(['failed', 'failed']);
      const { order } = await pendingOrder('razorpay');

      await returnToCart(order.id).expect(200);

      expect((await orderRow(order.id)).abandonedAt).toBeInstanceOf(Date);
      expect(await stockOf()).toBe(100);
    });

    it('skips the Razorpay lookup on placeholder keys — there is no account to ask', async () => {
      // No `razorpayIsConfigured()`: the e2e env carries the `.env.example` placeholders.
      const lookup = stubRazorpayOrderPayments(new Error('must not be called'));
      const { order } = await pendingOrder('razorpay');

      await returnToCart(order.id).expect(200);

      expect(lookup).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------
  // Skipped lines are reported, never thrown
  // ---------------------------------------------------------------------

  describe('lines it cannot restore', () => {
    it('reports a maker already in the basket, and still cancels the order and restores the stock', async () => {
      const { order } = await pendingOrder('wallet');
      // The buyer filled the basket from somebody else in the meantime.
      const other = await createKitchen(h, { name: 'Other Kitchen' });
      const otherProduct = await createProduct(h, other.vendor.id, categoryId, { kind: 'craft' });
      await fillCart(1, { forProductId: otherProduct.id, forSku: otherProduct.defaultWeightSku as string });

      const res = await returnToCart(order.id).expect(200);

      expect(res.body.restored).toEqual([]);
      expect(res.body.skipped).toEqual([
        { name: 'Mango thokku pickle', reason: 'From a different maker than what is already in your basket' },
      ]);
      expect((await orderRow(order.id)).status).toBe('cancelled');
      expect(await stockOf()).toBe(100);
      // The basket is what it was: the other maker's one line.
      const lines = await cartLines();
      expect(lines).toHaveLength(1);
      expect(lines[0].productId).toBe(otherProduct.id);
    });

    it('reports a listing the maker has paused since', async () => {
      const { order } = await pendingOrder('wallet');
      await h.prisma.product.update({ where: { id: productId }, data: { isAvailable: false } });

      const res = await returnToCart(order.id).expect(200);

      expect(res.body.skipped).toEqual([
        { name: 'Mango thokku pickle', reason: "The HomeKrafter isn't making this today" },
      ]);
      expect(await cartLines()).toHaveLength(0);
      expect(await stockOf()).toBe(100);
    });

    it('reports food while food orders are closed', async () => {
      // Food, placed while food is open; then the switch is thrown.
      const food = await createProduct(h, kitchen.vendor.id, categoryId, { kind: 'food', price: 100 });
      await fillCart(1, { forProductId: food.id, forSku: food.defaultWeightSku as string });
      const order = await placeOrder('wallet');
      const admin = await createActor(h, 'admin');
      await h.settings.update(admin.userId, { foodOrdersOpen: false });

      const res = await returnToCart(order.id).expect(200);

      expect(res.body.skipped).toEqual([{ name: food.name, reason: 'Food orders are coming soon' }]);
      expect(await cartLines()).toHaveLength(0);
    });

    it('reports a line that no longer fits the stock, rather than clamping it', async () => {
      const { order } = await pendingOrder('wallet', { quantity: 2 });
      // Everything that was put back is bought by somebody else first.
      await h.prisma.weightOption.update({ where: { sku }, data: { stock: 1 } });
      // (the restore adds 2 back on top of that 1, so 3 are on the shelf; ask for more than that)
      await h.prisma.cartItem.deleteMany({});
      await fillCart(2, { giftWrap: false });

      const res = await returnToCart(order.id).expect(200);

      // 1 on the shelf + 2 restored = 3; the basket holds 2 and wants 2 more.
      expect(res.body.skipped).toEqual([{ name: 'Mango thokku pickle', reason: 'Only 3 left' }]);
      expect((await cartLines())[0].quantity).toBe(2);
    });
  });

  // ---------------------------------------------------------------------
  // Who wins when a payment and the return arrive together
  // ---------------------------------------------------------------------

  describe('a payment and a return at the same moment', () => {
    /**
     * Whatever the interleaving, exactly one of them wins and the other is
     * refused — never both. Before the row locks a wallet payment could
     * debit and write `placed` over a `cancelled`: a paid order whose stock
     * had already been put back and whose items were already in somebody's
     * basket again, so the same goods could be sold twice.
     *
     * Repeated because the interleaving is the point: each round is a fresh
     * order, and across rounds the pay-first and return-first orderings
     * both come up.
     */
    it('wallet payment: exactly one wins, and the world agrees with the winner', async () => {
      const outcomes = { paid: 0, returned: 0 };

      for (let round = 0; round < 8; round += 1) {
        await h.prisma.cartItem.deleteMany({});
        await h.prisma.weightOption.update({ where: { sku }, data: { stock: 100 } });
        await fundWallet(buyer, 100_000);
        await h.prisma.walletTransaction.deleteMany({});

        const { order } = await pendingOrder('wallet', { quantity: 2 });

        const [pay, ret] = await Promise.all([
          h.api().post(`${API_PREFIX}/orders/${order.id}/pay`).set(auth(buyer)),
          returnToCart(order.id),
        ]);

        const row = await orderRow(order.id);
        const lines = await cartLines();
        const wallet = Number((await walletOf(buyer)).balance);

        // Never both, never neither, never a 500: one succeeds (the payment
        // is a POST that creates nothing, so 201; the return answers 200)
        // and the other is refused with a 409.
        const paid = pay.status === 201 && ret.status === 409;
        const returned = pay.status === 409 && ret.status === 200;
        expect({ pay: pay.status, ret: ret.status, paid, returned }).toMatchObject({
          paid: paid && !returned,
          returned: returned && !paid,
        });
        expect(paid || returned).toBe(true);

        if (pay.status === 201) {
          outcomes.paid += 1;
          expect(ret.body.error.code).toBe('ORDER_NOT_PENDING');
          expect(row.status).toBe('placed');
          expect(row.abandonedAt).toBeNull();
          expect(await stockOf()).toBe(98);
          expect(wallet).toBe(100_000 - Number(order.total));
          // Nothing left in the basket to be bought a second time.
          expect(lines).toHaveLength(0);
        } else {
          outcomes.returned += 1;
          expect(ret.status).toBe(200);
          expect(row.status).toBe('cancelled');
          expect(row.abandonedAt).toBeInstanceOf(Date);
          expect(await stockOf()).toBe(100);
          expect(wallet).toBe(100_000);
          expect(lines).toHaveLength(1);
          expect(lines[0].quantity).toBe(2);
        }
      }

      // Not an assertion on the mix — timing decides that — but the loop is
      // worthless if it only ever exercised one side.
      expect(outcomes.paid + outcomes.returned).toBe(8);
    }, 60_000);

    it('card payment: a webhook capture racing the return is either applied or credited, never both', async () => {
      for (let round = 0; round < 6; round += 1) {
        await h.prisma.cartItem.deleteMany({});
        await h.prisma.weightOption.update({ where: { sku }, data: { stock: 100 } });
        await fundWallet(buyer, 0);
        await h.prisma.walletTransaction.deleteMany({});

        const { order, razorpayOrderId } = await pendingOrder('razorpay', { quantity: 2 });

        const [webhook, ret] = await Promise.all([
          captureViaWebhook(razorpayOrderId!, `pay_race_${round}`),
          returnToCart(order.id),
        ]);
        expect(webhook).toEqual({ received: true });

        const row = await orderRow(order.id);
        const lines = await cartLines();
        const wallet = Number((await walletOf(buyer)).balance);
        const rp = await h.prisma.razorpayOrder.findUniqueOrThrow({ where: { razorpayOrderId: razorpayOrderId! } });

        // The money is always accounted for.
        expect(rp.status).toBe('captured');

        if (row.status === 'placed') {
          // The payment won; the return was refused.
          expect(ret.status).toBe(409);
          expect(ret.body.error.code).toBe('ORDER_NOT_PENDING');
          expect(await stockOf()).toBe(98);
          expect(wallet).toBe(0);
          expect(lines).toHaveLength(0);
        } else {
          // The return won; the payment is a late capture, credited once.
          expect(ret.status).toBe(200);
          expect(row.status).toBe('cancelled');
          expect(row.abandonedAt).toBeInstanceOf(Date);
          expect(row.refundStatus).toBe('refunded');
          expect(await stockOf()).toBe(100);
          expect(wallet).toBe(Number(order.total));
          expect(lines).toHaveLength(1);
          const credits = (await ledgerOf(buyer)).filter((t) => t.category === 'refund');
          expect(credits).toHaveLength(1);
        }
      }
    }, 60_000);
  });

  // ---------------------------------------------------------------------
  // A payment that lands after the order is gone
  // ---------------------------------------------------------------------

  describe('a payment that lands after the order was taken back', () => {
    async function returnedCardOrder() {
      const { order, razorpayOrderId } = await pendingOrder('razorpay');
      await returnToCart(order.id).expect(200);
      return { order, razorpayOrderId: razorpayOrderId! };
    }

    it('credits the buyer’s wallet with what was captured, once, and leaves the order cancelled', async () => {
      const { order, razorpayOrderId } = await returnedCardOrder();
      const before = Number((await walletOf(buyer)).balance);

      const outcome = await captureViaWebhook(razorpayOrderId, 'pay_late_1');
      expect(outcome).toEqual({ received: true });

      const row = await orderRow(order.id);
      // Not placed over a cancel, and no stock taken a second time.
      expect(row.status).toBe('cancelled');
      expect(row.refundStatus).toBe('refunded');
      expect(await stockOf()).toBe(100);

      const credits = (await ledgerOf(buyer)).filter((t) => t.category === 'refund');
      expect(credits).toHaveLength(1);
      expect(credits[0]).toMatchObject({ direction: 'credit', refType: 'order', refId: order.id });
      expect(Number(credits[0].amount)).toBe(Number(order.total));
      expect(credits[0].title).toContain(order.orderNumber);
      expect(Number((await walletOf(buyer)).balance)).toBe(before + Number(order.total));

      expect((await h.prisma.razorpayOrder.findUniqueOrThrow({ where: { razorpayOrderId } })).status).toBe('captured');
    });

    it('does not credit twice when Razorpay redelivers the same webhook', async () => {
      const { order, razorpayOrderId } = await returnedCardOrder();

      await captureViaWebhook(razorpayOrderId, 'pay_late_2');
      const second = await captureViaWebhook(razorpayOrderId, 'pay_late_2');

      expect(second).toEqual({ received: true, note: 'duplicate delivery — already processed' });
      const credits = (await ledgerOf(buyer)).filter((t) => t.category === 'refund');
      expect(credits).toHaveLength(1);
      expect(Number((await walletOf(buyer)).balance)).toBe(100_000 + Number(order.total));
    });

    // Each verify test below returns the order FIRST and only then turns
    // "Razorpay is configured" on: with real-looking keys the return's own
    // in-flight guard would ask Razorpay's real API about a fake order id.
    it('a verify call after the webhook says orderApplied: false, and credits nothing more', async () => {
      const { order, razorpayOrderId } = await returnedCardOrder();
      razorpayIsConfigured();
      await captureViaWebhook(razorpayOrderId, 'pay_late_3');

      const res = await verify(razorpayOrderId, 'pay_late_3', Number(order.total)).expect(200);

      expect(res.body).toEqual({ verified: true, status: 'captured', orderApplied: false });
      expect((await ledgerOf(buyer)).filter((t) => t.category === 'refund')).toHaveLength(1);
    });

    it('a verify call BEFORE the webhook credits the wallet and says orderApplied: false; the webhook then adds nothing', async () => {
      const { order, razorpayOrderId } = await returnedCardOrder();
      razorpayIsConfigured();

      const res = await verify(razorpayOrderId, 'pay_late_4', Number(order.total)).expect(200);
      expect(res.body).toEqual({ verified: true, status: 'captured', orderApplied: false });

      const webhook = await captureViaWebhook(razorpayOrderId, 'pay_late_4');
      expect(webhook).toEqual({ received: true, note: 'duplicate delivery — already processed' });

      // Exactly one credit from a verify + webhook pair.
      expect((await ledgerOf(buyer)).filter((t) => t.category === 'refund')).toHaveLength(1);
      expect(Number((await walletOf(buyer)).balance)).toBe(100_000 + Number(order.total));
    });

    it('a verify and a webhook fired together still credit once', async () => {
      const { order, razorpayOrderId } = await returnedCardOrder();
      razorpayIsConfigured();

      const [v] = await Promise.all([
        verify(razorpayOrderId, 'pay_late_5', Number(order.total)),
        captureViaWebhook(razorpayOrderId, 'pay_late_5'),
      ]);

      expect(v.status).toBe(200);
      expect(v.body.orderApplied).toBe(false);
      expect((await ledgerOf(buyer)).filter((t) => t.category === 'refund')).toHaveLength(1);
    });

    it('tells the buyer their money is in the wallet', async () => {
      const { order, razorpayOrderId } = await returnedCardOrder();
      await captureViaWebhook(razorpayOrderId, 'pay_late_6');

      const rows = await waitForNotification(buyer.userId, new RegExp(`Refund for order ${order.orderNumber}`));
      expect(rows.some((n) => n.body.includes('back in your Homekrafted wallet'))).toBe(true);
    });

    it('an ordinary verify on a pending order still says orderApplied: true', async () => {
      razorpayIsConfigured();
      const { order, razorpayOrderId } = await pendingOrder('razorpay');

      const res = await verify(razorpayOrderId!, 'pay_ok_1', Number(order.total)).expect(200);

      expect(res.body).toEqual({ verified: true, status: 'captured', orderApplied: true });
      expect((await orderRow(order.id)).status).toBe('placed');
      expect(await ledgerOf(buyer)).toHaveLength(0);
    });

    it('a capture on a plainly cancelled, never-paid order is credited the same way', async () => {
      // Not only the abandoned path: the buyer pressed Cancel on an order
      // whose payment sheet was still open, and the UPI approval landed after.
      const { order, razorpayOrderId } = await pendingOrder('razorpay');
      await h.api().post(`${API_PREFIX}/orders/${order.id}/cancel`).set(auth(buyer)).send({}).expect(201);

      await captureViaWebhook(razorpayOrderId!, 'pay_late_7');

      const credits = (await ledgerOf(buyer)).filter((t) => t.category === 'refund');
      expect(credits).toHaveLength(1);
      expect(Number(credits[0].amount)).toBe(Number(order.total));
      expect((await orderRow(order.id)).refundStatus).toBe('refunded');
    });

    it('a paid order that was then cancelled is not credited a second time by a stray capture', async () => {
      // Paid, cancelled, refunded to the wallet by `cancelOrder` — the money
      // is already back, so nothing else may be credited for it.
      const { order, razorpayOrderId } = await pendingOrder('razorpay');
      await captureViaWebhook(razorpayOrderId!, 'pay_first');
      await h.api().post(`${API_PREFIX}/orders/${order.id}/cancel`).set(auth(buyer)).send({}).expect(201);
      const afterCancel = Number((await walletOf(buyer)).balance);
      expect(afterCancel).toBe(100_000 + Number(order.total));

      // A second, different payment id arrives against the same Razorpay order.
      await captureViaWebhook(razorpayOrderId!, 'pay_stray');

      expect(Number((await walletOf(buyer)).balance)).toBe(afterCancel);
    });

    it('admin refund of an abandoned order is refused — nothing was ever paid', async () => {
      const { order } = await pendingOrder('wallet');
      await returnToCart(order.id).expect(200);
      const admin = await createActor(h, 'admin');

      const res = await h.api().post(`${API_PREFIX}/orders/${order.id}/refund`).set(auth(admin)).expect(409);

      expect(res.body.error.message).toMatch(/never paid/i);
      expect(await ledgerOf(buyer)).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------
  // Paying for an order whose items are gone
  // ---------------------------------------------------------------------

  describe('paying for an order whose items are no longer sold', () => {
    it('refuses a wallet payment for a listing the maker has paused, and takes no money', async () => {
      const { order } = await pendingOrder('wallet');
      await h.prisma.product.update({ where: { id: productId }, data: { isAvailable: false } });

      const res = await h.api().post(`${API_PREFIX}/orders/${order.id}/pay`).set(auth(buyer)).expect(409);

      expect(res.body.error.code).toBe('ORDER_ITEMS_UNAVAILABLE');
      expect(res.body.error.message).toContain('Mango thokku pickle');
      expect((await orderRow(order.id)).status).toBe('pending_payment');
      expect(await ledgerOf(buyer)).toHaveLength(0);
    });

    it('refuses to open a NEW Razorpay order for it', async () => {
      const { order } = await pendingOrder('razorpay');
      await h.prisma.razorpayOrder.deleteMany({});
      await h.prisma.product.update({ where: { id: productId }, data: { moderationStatus: 'hidden' } });

      const res = await h
        .api()
        .post(`${API_PREFIX}/payments/razorpay/order`)
        .set(auth(buyer))
        .send({ purpose: 'order', orderId: order.id })
        .expect(409);

      expect(res.body.error.code).toBe('ORDER_ITEMS_UNAVAILABLE');
      expect(await h.prisma.razorpayOrder.count()).toBe(0);
    });

    it('does NOT refuse a buyer who already has a Razorpay order open — they are mid-payment', async () => {
      const { order, razorpayOrderId } = await pendingOrder('razorpay');
      await h.prisma.product.update({ where: { id: productId }, data: { isAvailable: false } });

      const res = await h
        .api()
        .post(`${API_PREFIX}/payments/razorpay/order`)
        .set(auth(buyer))
        .send({ purpose: 'order', orderId: order.id })
        .expect(201);

      // Handed the one that is already open.
      expect(res.body.razorpayOrderId).toBe(razorpayOrderId);
    });

    it('a capture is applied whatever has happened to the listing since — the money has already moved', async () => {
      const { order, razorpayOrderId } = await pendingOrder('razorpay');
      await h.prisma.product.update({ where: { id: productId }, data: { isAvailable: false } });

      await captureViaWebhook(razorpayOrderId!, 'pay_paused_1');

      expect((await orderRow(order.id)).status).toBe('placed');
    });

    it('refuses to pay for food once food orders are closed', async () => {
      const food = await createProduct(h, kitchen.vendor.id, categoryId, { kind: 'food', price: 100 });
      await fillCart(1, { forProductId: food.id, forSku: food.defaultWeightSku as string });
      const order = await placeOrder('wallet');
      const admin = await createActor(h, 'admin');
      await h.settings.update(admin.userId, { foodOrdersOpen: false });

      const res = await h.api().post(`${API_PREFIX}/orders/${order.id}/pay`).set(auth(buyer)).expect(409);

      expect(res.body.error.code).toBe('FOOD_COMING_SOON');
      expect(await ledgerOf(buyer)).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------
  // An abandoned order is not an order anybody has
  // ---------------------------------------------------------------------

  describe('what an abandoned order is left out of', () => {
    it('is not in the buyer’s orders or history, yet still opens by id', async () => {
      const { order: kept } = await pendingOrder('wallet');
      await h.api().post(`${API_PREFIX}/orders/${kept.id}/pay`).set(auth(buyer)).expect(201);
      const { order: abandoned } = await pendingOrder('wallet');
      await returnToCart(abandoned.id).expect(200);

      const list = await h.api().get(`${API_PREFIX}/orders`).set(auth(buyer)).expect(200);
      expect(list.body.items.map((o: { id: string }) => o.id)).toEqual([kept.id]);
      expect(list.body.total).toBe(1);

      const history = await h.api().get(`${API_PREFIX}/orders/history`).set(auth(buyer)).expect(200);
      expect(history.body.map((e: { id: string }) => e.id)).not.toContain(abandoned.id);
      expect(history.body).toHaveLength(1);

      // A shared link must not 404.
      const one = await h.api().get(`${API_PREFIX}/orders/${abandoned.id}`).set(auth(buyer)).expect(200);
      expect(one.body.status).toBe('cancelled');
    });

    it('is not in the kitchen’s order queue, yet its link still opens', async () => {
      const seller = await createActor(h, 'seller', { sellerId: kitchen.seller.id });
      const { order: kept } = await pendingOrder('wallet');
      await h.api().post(`${API_PREFIX}/orders/${kept.id}/pay`).set(auth(buyer)).expect(201);
      const { order: abandoned } = await pendingOrder('wallet');
      await returnToCart(abandoned.id).expect(200);

      const list = await h.api().get(`${API_PREFIX}/seller/orders`).set(auth(seller)).expect(200);
      expect(list.body.items.map((o: { id: string }) => o.id)).toEqual([kept.id]);

      await h.api().get(`${API_PREFIX}/seller/orders/${abandoned.id}`).set(auth(seller)).expect(200);
    });

    it('does not lower a maker’s public cancellation rate', async () => {
      // One delivered, one genuinely cancelled: 1 of 2 settled = 0.5. An
      // abandoned checkout is then added — it must move nothing.
      await createOrder(h, { userId: buyer.userId, addressId, status: 'delivered', items: [{ productId, name: 'Pickle', price: PRICE }] });
      await createOrder(h, { userId: buyer.userId, addressId, status: 'cancelled', items: [{ productId, name: 'Pickle', price: PRICE }] });
      const { order } = await pendingOrder('wallet');
      await returnToCart(order.id).expect(200);

      const res = await h.api().get(`${API_PREFIX}/vendors/${kitchen.vendor.slug}/profile`).expect(200);

      expect(res.body.stats.cancellationRate).toBe(0.5);
      expect(res.body.stats.ordersDelivered).toBe(1);
    });

    it('is not counted in the kitchen’s dashboard, analytics or first-order lookup', async () => {
      const seller = await createActor(h, 'seller', { sellerId: kitchen.seller.id });
      const { order } = await pendingOrder('wallet');
      await returnToCart(order.id).expect(200);

      const dashboard = await h.api().get(`${API_PREFIX}/seller/dashboard`).set(auth(seller)).expect(200);
      expect(dashboard.body.todayOrdersCount).toBe(0);
      expect(dashboard.body.todayRevenue).toBe(0);

      const analytics = await h.api().get(`${API_PREFIX}/seller/analytics?days=30`).set(auth(seller)).expect(200);
      expect(analytics.body.totals.orderCount).toBe(0);
      // A cancellation the kitchen caused would read as 1 of 1 settled.
      expect(analytics.body.totals.cancellationRate).toBeNull();

      // …and it must not make the buyer's first real order read as a repeat.
      const { order: real } = await pendingOrder('wallet');
      await h.api().post(`${API_PREFIX}/orders/${real.id}/pay`).set(auth(buyer)).expect(201);
      const after = await h.api().get(`${API_PREFIX}/seller/analytics?days=30`).set(auth(seller)).expect(200);
      expect(after.body.totals.orderCount).toBe(1);
      expect(after.body.totals.repeatRate).toBe(0);
    });

    it('is left out of the admin order list, its total and the export — but a search or a link still finds it', async () => {
      const admin = await createActor(h, 'admin');
      const { order: kept } = await pendingOrder('wallet');
      await h.api().post(`${API_PREFIX}/orders/${kept.id}/pay`).set(auth(buyer)).expect(201);
      const { order: abandoned } = await pendingOrder('wallet');
      await returnToCart(abandoned.id).expect(200);

      // The browse list and its total agree with the dashboard: one order.
      const list = await h.api().get(`${API_PREFIX}/admin/orders`).set(auth(admin)).expect(200);
      expect(list.body.items.map((row: { reference: string }) => row.reference)).toEqual([kept.orderNumber]);
      expect(list.body.total).toBe(1);

      // The CSV export is built from the same read.
      const csv = await h.api().get(`${API_PREFIX}/admin/exports/orders`).set(auth(admin)).expect(200);
      // Its "Order ID" column is `marketplace:<id>`, not the order number.
      expect(csv.text).toContain(kept.id);
      expect(csv.text).not.toContain(abandoned.id);

      // Support looking for the reference a buyer quotes must still find it,
      // labelled for what it is.
      const found = await h
        .api()
        .get(`${API_PREFIX}/admin/orders?q=${encodeURIComponent(abandoned.orderNumber)}`)
        .set(auth(admin))
        .expect(200);
      expect(found.body.items).toHaveLength(1);
      expect(found.body.items[0]).toMatchObject({ reference: abandoned.orderNumber, abandoned: true });

      // …and by id, with no status to correct.
      const summary = await h
        .api()
        .get(`${API_PREFIX}/admin/orders/marketplace/${abandoned.id}/summary`)
        .set(auth(admin))
        .expect(200);
      expect(summary.body).toMatchObject({ abandoned: true, statusOptions: [] });
    });

    it('cannot be moved to a live status by an admin — that would leave an order nobody can see', async () => {
      const admin = await createActor(h, 'admin');
      const { order } = await pendingOrder('wallet');
      await returnToCart(order.id).expect(200);

      const res = await h
        .api()
        .patch(`${API_PREFIX}/admin/orders/marketplace/${order.id}/status`)
        .set(auth(admin))
        .send({ status: 'placed' })
        .expect(409);

      expect(res.body.error.message).toMatch(/never paid/i);
      const row = await orderRow(order.id);
      expect(row.status).toBe('cancelled');
      expect(row.abandonedAt).toBeInstanceOf(Date);
      // Nothing was re-decremented, and nobody was told it was placed.
      expect(await stockOf()).toBe(100);
    });

    it('is not counted in the admin dashboard’s orders or the seller detail', async () => {
      const admin = await createActor(h, 'admin');
      const { order } = await pendingOrder('wallet');
      await returnToCart(order.id).expect(200);

      const dashboard = await h.api().get(`${API_PREFIX}/admin/dashboard`).set(auth(admin)).expect(200);
      expect(dashboard.body.ordersTotalCount).toBe(0);
      expect(dashboard.body.ordersTodayCount).toBe(0);
      expect(dashboard.body.gmvTotal).toBe(0);

      const detail = await h.api().get(`${API_PREFIX}/admin/sellers/${kitchen.seller.id}/detail`).set(auth(admin)).expect(200);
      expect(detail.body.activity.orderCount).toBe(0);
      expect(detail.body.activity.unitsSold).toBe(0);
      expect(detail.body.activity.revenue).toBe(0);
      expect(detail.body.activity.lastOrderAt).toBeUndefined();
    });
  });
});
