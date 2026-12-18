import { AdminScope, DeliveryJobStatus, OrderStatus, RiderStatus } from '@prisma/client';
import { DispatchService } from '../../src/rider/dispatch.service';
import { RiderLocationRetentionService } from '../../src/rider/location-retention.service';
import { DeliveryJobsService } from '../../src/rider/delivery-jobs.service';
import {
  API_PREFIX,
  Actor,
  Harness,
  auth,
  createActor,
  createCategory,
  createHarness,
  createKitchen,
  createProduct,
  errorOf,
  resetDatabase,
} from './harness';

const actorFromToken = (token: string): Actor => ({ userId: '', email: '', token });

const PICKUP = { lat: 30.7196, lng: 76.7601 };
const DROP = { lat: 30.7266, lng: 76.7554 };

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq += 1)}`;

/**
 * R4 round 2 — what the admin fleet screens need from the server: money on a
 * rider's detail, the queue's counts and search, who a deposit or payout is
 * for, payout periods that cannot pay a day twice, the despatch queue's four
 * tabs, dispatching by order number, the rider contact settings, and the
 * location-ping purge that must not depend on the dispatch flag.
 *
 * Every rule below is named for what it protects and every expected number is
 * worked out by hand in the test that uses it. Nothing mocks Prisma.
 */
describe('the admin fleet console (R4 round 2)', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    world = undefined;
  });

  // -------------------------------------------------------------------
  // Fixtures
  // -------------------------------------------------------------------

  async function adminWith(scopes: AdminScope[]): Promise<Actor> {
    const admin = await createActor(h, 'admin');
    await h.prisma.user.update({ where: { id: admin.userId }, data: { adminScopes: scopes } });
    return admin;
  }

  /** A rider straight into the database — fast, and the fixture is not the subject. */
  async function plainRider(
    opts: {
      status?: RiderStatus;
      fullName?: string | null;
      accountName?: string;
      phone?: string | null;
      deletionRequestedAt?: Date | null;
      homeZoneId?: string;
    } = {},
  ) {
    const phone = opts.phone === undefined ? `+9198${String(1000 + seq++).padStart(8, '0')}` : opts.phone;
    const user = await h.prisma.user.create({
      data: {
        name: opts.accountName ?? 'Account Name',
        email: `rider-${uniq()}@example.test`,
        phone,
        role: 'rider',
        referralCode: `REF${uniq().toUpperCase()}`,
      },
    });
    const rider = await h.prisma.rider.create({
      data: {
        userId: user.id,
        status: opts.status ?? 'approved',
        fullName: opts.fullName === undefined ? 'Test Rider' : opts.fullName,
        approvedAt: opts.status === 'applied' || opts.status === 'under_review' ? null : new Date('2026-01-01T00:00:00.000Z'),
        deletionRequestedAt: opts.deletionRequestedAt ?? null,
        homeZoneId: opts.homeZoneId,
      },
    });
    return { userId: user.id, riderId: rider.id, phone };
  }

  /** A rider who can call `/rider/*`: enrolled through the real route, then set to approved. */
  async function signedInRider() {
    const consumer = await createActor(h, 'consumer');
    const enrol = await h.api().post(`${API_PREFIX}/rider-enrolment`).set(auth(consumer)).send({}).expect(200);
    const rider = await h.prisma.rider.findUniqueOrThrow({ where: { userId: consumer.userId } });
    await h.prisma.rider.update({ where: { id: rider.id }, data: { status: 'approved', fullName: 'Signed In Rider', approvedAt: new Date() } });
    return { actor: actorFromToken(enrol.body.accessToken as string), riderId: rider.id, userId: consumer.userId };
  }

  interface World {
    buyer: Actor;
    addressId: string;
    categoryId: string;
  }
  let world: World | undefined;
  async function getWorld(): Promise<World> {
    if (world) return world;
    const buyer = await createActor(h, 'consumer');
    const address = await h.prisma.address.create({
      data: {
        userId: buyer.userId,
        label: 'Home',
        recipientName: 'Buyer',
        phone: '9111222333',
        line1: 'Somewhere 42',
        area: 'Sector 35',
        city: 'Chandigarh',
        state: 'Chandigarh',
        pincode: '160035',
        lat: DROP.lat,
        lng: DROP.lng,
      },
    });
    const category = await createCategory(h);
    world = { buyer, addressId: address.id, categoryId: category.id };
    return world;
  }

  /** An order with `kitchens` kitchens' worth of lines, at `status`, with a number a person can read out. */
  async function orderWith(opts: { orderNumber: string; status?: OrderStatus; kitchens?: string[] }) {
    const w = await getWorld();
    const names = opts.kitchens ?? ['Test Kitchen'];
    const vendors = [];
    const items = [];
    for (const name of names) {
      const { vendor } = await createKitchen(h, { name, lat: PICKUP.lat, lng: PICKUP.lng });
      const product = await createProduct(h, vendor.id, w.categoryId, { price: 200 });
      vendors.push(vendor);
      items.push({ productId: product.id, name: product.name, quantity: 1, price: 200, addressId: w.addressId, sku: `sku-${uniq()}` });
    }
    const order = await h.prisma.order.create({
      data: {
        orderNumber: opts.orderNumber,
        userId: w.buyer.userId,
        status: opts.status ?? 'placed',
        subtotal: 200 * names.length,
        total: 200 * names.length,
        paymentMethod: 'wallet',
        shippingAddressIds: [w.addressId],
        items: { create: items },
      },
    });
    return { order, vendors };
  }

  /** A delivery job written straight to the table, in whatever state a test needs. */
  async function jobFor(
    order: { id: string },
    vendor: { id: string },
    opts: {
      status?: DeliveryJobStatus;
      otpAttempts?: number;
      totalPay?: number;
      deliveredAt?: Date;
      riderId?: string | null;
      jobNumber?: string;
      codAmount?: number;
    } = {},
  ) {
    const w = await getWorld();
    return h.prisma.deliveryJob.create({
      data: {
        jobNumber: opts.jobNumber ?? `HK-J-${uniq()}`,
        orderId: order.id,
        vendorId: vendor.id,
        addressId: w.addressId,
        riderId: opts.riderId ?? null,
        status: opts.status ?? 'unassigned',
        pickupLat: PICKUP.lat,
        pickupLng: PICKUP.lng,
        dropLat: DROP.lat,
        dropLng: DROP.lng,
        distanceKm: 1.3,
        deliveryOtp: '4821',
        otpAttempts: opts.otpAttempts ?? 0,
        basePay: opts.totalPay ?? 25,
        totalPay: opts.totalPay ?? 25,
        deliveredAt: opts.deliveredAt,
        codAmount: opts.codAmount,
      },
    });
  }

  // ===================================================================
  // S-1 — a rider's money on the detail screen
  // ===================================================================

  describe('GET /admin/riders/:id — what the rider owes, summed from the ledger', () => {
    it('cashBalance is the ledger sum after a collected COD and a verified deposit, and equals what the rider sees on their own Cash screen', async () => {
      const rider = await signedInRider();
      const finance = await adminWith(['finance']);
      const admin = await adminWith(['riders']);

      // The rider collected ₹500.50 in cash (the deliver route writes this row) …
      await h.prisma.riderCashEntry.create({ data: { riderId: rider.riderId, type: 'cod_collected', amount: 500.5 } });
      // … paid ₹300.25 back by UPI, and finance verified it through the real route (which writes the ledger row) …
      const paid = await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 300.25, utr: '111111111111' } });
      await h.api().post(`${API_PREFIX}/admin/rider-deposits/${paid.id}/verify`).set(auth(finance)).expect(201);
      // … and has sent ₹99.75 more that nobody has checked yet (no ledger row until it is verified).
      await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 99.75, utr: '222222222222' } });
      // A rejected deposit is not waiting on anybody.
      await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 40, utr: '333333333333', status: 'rejected' } });
      // Payouts: one waiting, one paid, one rejected — only the waiting one is on finance's plate.
      const period = (n: number) => ({ periodStart: new Date(`2026-01-0${n}T00:00:00.000Z`), periodEnd: new Date(`2026-01-0${n}T23:59:59.999Z`) });
      await h.prisma.riderPayout.create({ data: { riderId: rider.riderId, ...period(1), earnings: 10, net: 10, status: 'pending' } });
      await h.prisma.riderPayout.create({ data: { riderId: rider.riderId, ...period(2), earnings: 10, net: 10, status: 'paid' } });
      await h.prisma.riderPayout.create({ data: { riderId: rider.riderId, ...period(3), earnings: 10, net: 10, status: 'rejected' } });

      const detail = await h.api().get(`${API_PREFIX}/admin/riders/${rider.riderId}`).set(auth(admin)).expect(200);

      // 500.50 − 300.25 = 200.25 owed; 99.75 pending (the rejected 40 is not); 1 payout pending.
      expect(detail.body.cashBalance).toBe(200.25);
      expect(detail.body.pendingDepositsAmount).toBe(99.75);
      expect(detail.body.pendingPayoutsCount).toBe(1);

      const own = await h.api().get(`${API_PREFIX}/rider/cash`).set(auth(rider.actor)).expect(200);
      expect(own.body.balance).toBe(detail.body.cashBalance);
    });

    it('a rider with nothing on the ledger owes nothing, and says so with zeros rather than leaving the fields out', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);

      const detail = await h.api().get(`${API_PREFIX}/admin/riders/${rider.riderId}`).set(auth(admin)).expect(200);

      expect(detail.body).toMatchObject({ cashBalance: 0, pendingDepositsAmount: 0, pendingPayoutsCount: 0 });
    });

    it('a rider is never shown another rider’s money', async () => {
      const a = await plainRider();
      const b = await plainRider();
      await h.prisma.riderCashEntry.create({ data: { riderId: a.riderId, type: 'cod_collected', amount: 700 } });
      const admin = await adminWith(['riders']);

      const detailB = await h.api().get(`${API_PREFIX}/admin/riders/${b.riderId}`).set(auth(admin)).expect(200);
      expect(detailB.body.cashBalance).toBe(0);
      const detailA = await h.api().get(`${API_PREFIX}/admin/riders/${a.riderId}`).set(auth(admin)).expect(200);
      expect(detailA.body.cashBalance).toBe(700);
    });
  });

  // ===================================================================
  // S-2 — the queue's counts and its search
  // ===================================================================

  describe('GET /admin/riders — summary, search and "no status"', () => {
    async function fleet() {
      const rows = {
        applied: await plainRider({ status: 'applied', fullName: 'Applied Person' }),
        review1: await plainRider({ status: 'under_review', fullName: 'Review One' }),
        review2: await plainRider({ status: 'under_review', fullName: 'Review Two' }),
        approved1: await plainRider({ status: 'approved', fullName: 'Asha Verma', accountName: 'asha account', phone: '+919876543210' }),
        approved2: await plainRider({ status: 'approved', fullName: 'Bala Krishnan', deletionRequestedAt: new Date('2026-09-19T05:00:00.000Z') }),
        approved3: await plainRider({ status: 'approved', fullName: 'Chitra Devi' }),
        rejected: await plainRider({ status: 'rejected', fullName: 'Rejected Person' }),
        suspended: await plainRider({ status: 'suspended', fullName: 'Suspended Person' }),
        deactivated: await plainRider({ status: 'deactivated', fullName: 'Left Person', deletionRequestedAt: new Date('2026-09-18T05:00:00.000Z') }),
      };
      return rows;
    }

    // 1 applied, 2 under review, 3 approved, 1 rejected, 1 suspended, 1 deactivated; two of them (an approved and the deactivated) have asked to close their account.
    const SUMMARY = { applied: 1, under_review: 2, approved: 3, rejected: 1, suspended: 1, deactivated: 1, deletionRequested: 2 };

    it('summary is counted from the rows, and no filter — status, zone, search — changes it', async () => {
      await fleet();
      const admin = await adminWith(['riders']);

      const byDefault = await h.api().get(`${API_PREFIX}/admin/riders`).set(auth(admin)).expect(200);
      expect(byDefault.body.summary).toEqual(SUMMARY);
      expect(byDefault.body.total).toBe(2); // the default view is the review queue: two applications waiting

      const approvedOnly = await h.api().get(`${API_PREFIX}/admin/riders?status=approved`).set(auth(admin)).expect(200);
      expect(approvedOnly.body.summary).toEqual(SUMMARY);
      expect(approvedOnly.body.total).toBe(3);

      const noMatch = await h.api().get(`${API_PREFIX}/admin/riders?status=approved&zoneId=no-such-zone`).set(auth(admin)).expect(200);
      expect(noMatch.body.total).toBe(0);
      expect(noMatch.body.summary).toEqual(SUMMARY);

      const searched = await h.api().get(`${API_PREFIX}/admin/riders?q=Bala`).set(auth(admin)).expect(200);
      expect(searched.body.summary).toEqual(SUMMARY);
    });

    it('an empty fleet is seven zeros, not missing keys', async () => {
      const admin = await adminWith(['riders']);
      const res = await h.api().get(`${API_PREFIX}/admin/riders`).set(auth(admin)).expect(200);
      expect(res.body.summary).toEqual({ applied: 0, under_review: 0, approved: 0, rejected: 0, suspended: 0, deactivated: 0, deletionRequested: 0 });
    });

    it('`deletionRequested` counts exactly the riders the deletion view lists, so the badge and the list agree', async () => {
      const rows = await fleet();
      const admin = await adminWith(['riders']);

      const view = await h.api().get(`${API_PREFIX}/admin/riders?deletionRequested=true`).set(auth(admin)).expect(200);
      expect(view.body.total).toBe(view.body.summary.deletionRequested);
      expect(view.body.items.map((i: { id: string }) => i.id).sort()).toEqual([rows.approved2.riderId, rows.deactivated.riderId].sort());
    });

    it('`status=all` lists every rider, whatever their status', async () => {
      await fleet();
      const admin = await adminWith(['riders']);
      const res = await h.api().get(`${API_PREFIX}/admin/riders?status=all&pageSize=100`).set(auth(admin)).expect(200);
      expect(res.body.total).toBe(9);
    });

    it('a search finds a rider by the name on their application, or by their account name — in any status, though the default view is the review queue', async () => {
      const rows = await fleet();
      const admin = await adminWith(['riders']);
      const ids = (body: { items: { id: string }[] }) => body.items.map((i) => i.id);

      const byApplicationName = await h.api().get(`${API_PREFIX}/admin/riders?q=asha%20verma`).set(auth(admin)).expect(200);
      expect(ids(byApplicationName.body)).toEqual([rows.approved1.riderId]); // approved, found without asking for "approved"

      const byAccountName = await h.api().get(`${API_PREFIX}/admin/riders?q=ASHA%20ACCOUNT`).set(auth(admin)).expect(200);
      expect(ids(byAccountName.body)).toEqual([rows.approved1.riderId]);
    });

    it('a search finds a rider by any part of their phone, typed with spaces and hyphens the way people type it', async () => {
      const rows = await fleet();
      const admin = await adminWith(['riders']);

      const part = await h.api().get(`${API_PREFIX}/admin/riders?q=98765`).set(auth(admin)).expect(200);
      expect(part.body.items.map((i: { id: string }) => i.id)).toEqual([rows.approved1.riderId]);

      const typed = await h.api().get(`${API_PREFIX}/admin/riders?q=${encodeURIComponent('+91 98765-43210')}`).set(auth(admin)).expect(200);
      expect(typed.body.items.map((i: { id: string }) => i.id)).toEqual([rows.approved1.riderId]);
    });

    it('a search finds a rider by the start of their id', async () => {
      const rows = await fleet();
      const admin = await adminWith(['riders']);

      // Sixteen characters, not twelve. A cuid is `c` + an eight-character
      // millisecond timestamp + a four-character counter + …, so the first
      // twelve are shared by any two ids minted in the same millisecond and
      // whose counters differ only in their last digit — which is exactly how
      // `fleet()` mints nine riders — and the search then (rightly) returned
      // two riders, failing this test on a coin-flip. The sixteenth character
      // is the counter's last, which no two ids of one process share.
      const res = await h.api().get(`${API_PREFIX}/admin/riders?q=${rows.approved3.riderId.slice(0, 16)}`).set(auth(admin)).expect(200);
      expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([rows.approved3.riderId]);
    });

    it('`%` and `_` in a search are characters, not wildcards: q=%% and q=__ do not list the whole fleet, and a name that really contains a percent sign is found by it', async () => {
      const rows = await fleet(); // nine riders, none with a percent sign or an underscore in a name or a phone
      const admin = await adminWith(['riders']);
      const odd = await plainRider({ status: 'approved', fullName: '100% Rider' });

      for (const q of ['%%', '__', '%25', '_%']) {
        const res = await h.api().get(`${API_PREFIX}/admin/riders?q=${encodeURIComponent(q)}`).set(auth(admin)).expect(200);
        expect(res.body).toMatchObject({ total: 0, items: [] });
      }

      const literal = await h.api().get(`${API_PREFIX}/admin/riders?q=${encodeURIComponent('0% R')}`).set(auth(admin)).expect(200);
      expect(literal.body.items.map((i: { id: string }) => i.id)).toEqual([odd.riderId]);
      expect(rows.applied.riderId).toBeDefined();
    });

    it('an explicit status narrows a search, and a search that matches nobody is an empty list, not an error', async () => {
      await fleet();
      const admin = await adminWith(['riders']);

      const narrowed = await h.api().get(`${API_PREFIX}/admin/riders?q=Person&status=suspended`).set(auth(admin)).expect(200);
      expect(narrowed.body.items.map((i: { fullName: string }) => i.fullName)).toEqual(['Suspended Person']);

      const nobody = await h.api().get(`${API_PREFIX}/admin/riders?q=zzzzzz`).set(auth(admin)).expect(200);
      expect(nobody.body).toMatchObject({ total: 0, items: [] });
    });

    it('a search term shorter than two characters is refused with a sentence, and a blank one is the same as none', async () => {
      await fleet();
      const admin = await adminWith(['riders']);

      const tooShort = await h.api().get(`${API_PREFIX}/admin/riders?q=a`).set(auth(admin)).expect(400);
      expect(JSON.stringify(errorOf(tooShort))).toMatch(/q/);

      const blank = await h.api().get(`${API_PREFIX}/admin/riders?q=%20%20`).set(auth(admin)).expect(200);
      expect(blank.body.total).toBe(2); // no search at all: the ordinary review queue
    });

    it('deletionRequested with no status is not narrowed to the review queue: it spans every status', async () => {
      const rows = await fleet();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/riders?deletionRequested=true`).set(auth(admin)).expect(200);
      // An approved rider and a deactivated one — neither is `under_review`, the default the request must not be intersected with.
      expect(res.body.items.map((i: { status: string }) => i.status).sort()).toEqual(['approved', 'deactivated']);
      expect(res.body.items.map((i: { id: string }) => i.id).sort()).toEqual([rows.approved2.riderId, rows.deactivated.riderId].sort());
    });
  });

  // ===================================================================
  // S-3 — whose deposit, whose payout
  // ===================================================================

  describe('GET /admin/rider-deposits and /admin/rider-payouts — who it is for, and the tabs', () => {
    async function depositsFixture() {
      const asha = await plainRider({ fullName: 'Asha Verma', phone: '+919876543210' });
      const nameless = await plainRider({ fullName: null, accountName: 'Account Fallback', phone: null });
      // Asha owes ₹500 collected − ₹200 verified deposit = ₹300. The nameless rider has no ledger rows.
      await h.prisma.riderCashEntry.create({ data: { riderId: asha.riderId, type: 'cod_collected', amount: 500 } });
      await h.prisma.riderCashEntry.create({ data: { riderId: asha.riderId, type: 'deposit', amount: -200 } });
      const at = (day: number) => new Date(`2026-09-${String(day).padStart(2, '0')}T10:00:00.000Z`);
      const oldestPending = await h.prisma.riderDeposit.create({ data: { riderId: asha.riderId, amount: 100, utr: '100000000001', createdAt: at(10) } });
      const newerPending = await h.prisma.riderDeposit.create({ data: { riderId: nameless.riderId, amount: 50, utr: '100000000002', createdAt: at(12) } });
      const verified = await h.prisma.riderDeposit.create({ data: { riderId: asha.riderId, amount: 200, utr: '100000000003', status: 'verified', createdAt: at(8) } });
      const rejected = await h.prisma.riderDeposit.create({ data: { riderId: nameless.riderId, amount: 25, utr: '100000000004', status: 'rejected', createdAt: at(14) } });
      return { asha, nameless, oldestPending, newerPending, verified, rejected };
    }

    it('every deposit says who paid and what they still owe, and pending goes oldest first', async () => {
      const f = await depositsFixture();
      const finance = await adminWith(['finance']);

      const res = await h.api().get(`${API_PREFIX}/admin/rider-deposits`).set(auth(finance)).expect(200);

      expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([f.oldestPending.id, f.newerPending.id]); // the one waiting longest first
      expect(res.body.items[0]).toMatchObject({
        riderId: f.asha.riderId,
        rider: { id: f.asha.riderId, fullName: 'Asha Verma', phone: '+919876543210' },
        riderCashBalance: 300, // 500 − 200
        amount: 100,
        utr: '100000000001',
      });
      // No application name: the account's name stands in. No phone: null, not a missing key.
      expect(res.body.items[1]).toMatchObject({
        rider: { id: f.nameless.riderId, fullName: 'Account Fallback', phone: null },
        riderCashBalance: 0,
      });
    });

    it('`status=all` is the whole history, newest first; `verified` and `rejected` narrow it; and the summary never moves', async () => {
      const f = await depositsFixture();
      const finance = await adminWith(['finance']);
      const SUMMARY = { pending: 2, verified: 1, rejected: 1 };

      const all = await h.api().get(`${API_PREFIX}/admin/rider-deposits?status=all`).set(auth(finance)).expect(200);
      expect(all.body.total).toBe(4);
      expect(all.body.items.map((i: { id: string }) => i.id)).toEqual([f.rejected.id, f.newerPending.id, f.oldestPending.id, f.verified.id]); // 14, 12, 10, 8 September
      expect(all.body.summary).toEqual(SUMMARY);

      const verified = await h.api().get(`${API_PREFIX}/admin/rider-deposits?status=verified`).set(auth(finance)).expect(200);
      expect(verified.body.items.map((i: { id: string }) => i.id)).toEqual([f.verified.id]);
      expect(verified.body.summary).toEqual(SUMMARY);

      const rejected = await h.api().get(`${API_PREFIX}/admin/rider-deposits?status=rejected`).set(auth(finance)).expect(200);
      expect(rejected.body.total).toBe(1);
      expect(rejected.body.summary).toEqual(SUMMARY);

      await h.api().get(`${API_PREFIX}/admin/rider-deposits?status=bogus`).set(auth(finance)).expect(400);
    });

    it('verifying a deposit answers with the row as the list shows it — who, and the balance AFTER the verify', async () => {
      const f = await depositsFixture();
      const finance = await adminWith(['finance']);

      const res = await h.api().post(`${API_PREFIX}/admin/rider-deposits/${f.oldestPending.id}/verify`).set(auth(finance)).expect(201);

      // Asha owed ₹300; the ₹100 deposit is now on the ledger: ₹200.
      expect(res.body).toMatchObject({ status: 'verified', rider: { id: f.asha.riderId, fullName: 'Asha Verma' }, riderCashBalance: 200 });
    });

    it('payouts carry who they are for, `status=all` shows the history, and the summary counts every status whichever tab is open', async () => {
      const asha = await plainRider({ fullName: 'Asha Verma', phone: '+919876543210' });
      const bala = await plainRider({ fullName: null, accountName: 'Bala Account', phone: null });
      const week = (n: number) => ({ periodStart: new Date(`2026-01-0${n}T00:00:00.000Z`), periodEnd: new Date(`2026-01-0${n}T23:59:59.999Z`) });
      const pending = await h.prisma.riderPayout.create({ data: { riderId: asha.riderId, ...week(1), earnings: 100, net: 100 } });
      const paid = await h.prisma.riderPayout.create({ data: { riderId: bala.riderId, ...week(2), earnings: 60, net: 60, status: 'paid' } });
      const rejected = await h.prisma.riderPayout.create({ data: { riderId: asha.riderId, ...week(3), earnings: 30, net: 30, status: 'rejected' } });
      const finance = await adminWith(['finance']);
      const SUMMARY = { pending: 1, paid: 1, rejected: 1 };

      const queue = await h.api().get(`${API_PREFIX}/admin/rider-payouts`).set(auth(finance)).expect(200);
      expect(queue.body.items).toHaveLength(1);
      expect(queue.body.items[0]).toMatchObject({ id: pending.id, rider: { id: asha.riderId, fullName: 'Asha Verma', phone: '+919876543210' } });
      expect(queue.body.summary).toEqual(SUMMARY);

      const all = await h.api().get(`${API_PREFIX}/admin/rider-payouts?status=all`).set(auth(finance)).expect(200);
      expect(all.body.total).toBe(3);
      expect(all.body.items.map((i: { id: string }) => i.id)).toEqual([rejected.id, paid.id, pending.id]); // latest period first
      expect(all.body.items.find((i: { id: string }) => i.id === paid.id).rider).toEqual({ id: bala.riderId, fullName: 'Bala Account', phone: null });
      expect(all.body.summary).toEqual(SUMMARY);

      const paidTab = await h.api().get(`${API_PREFIX}/admin/rider-payouts?status=paid`).set(auth(finance)).expect(200);
      expect(paidTab.body.items.map((i: { id: string }) => i.id)).toEqual([paid.id]);
      expect(paidTab.body.summary).toEqual(SUMMARY);

      await h.api().get(`${API_PREFIX}/admin/rider-payouts?status=bogus`).set(auth(finance)).expect(400);
    });

    it('both queues are still finance-only', async () => {
      const notFinance = await adminWith(['riders', 'orders']);
      await h.api().get(`${API_PREFIX}/admin/rider-deposits?status=all`).set(auth(notFinance)).expect(403);
      await h.api().get(`${API_PREFIX}/admin/rider-payouts?status=all`).set(auth(notFinance)).expect(403);
    });
  });

  // ===================================================================
  // S-4 — payout periods: only finished ones, and never a day twice
  // ===================================================================

  describe('POST /admin/rider-payouts/generate — finished periods, no day paid twice', () => {
    /**
     * Two riders and three delivered jobs, paid from `totalPay`:
     *  - Asha: ₹25 on Wed 7 Jan 2026 (14:30 IST) and ₹40 on Mon 12 Jan (10:00 IST).
     *  - Bala: ₹10 on Thu 8 Jan (09:30 IST).
     * The weeks are Mon 5 – Sun 11 Jan and Mon 12 – Sun 18 Jan, written as
     * the panel writes them (`T00:00:00.000Z` to `T23:59:59.999Z`).
     */
    async function twoRiders() {
      const asha = await plainRider({ fullName: 'Asha Verma' });
      const bala = await plainRider({ fullName: 'Bala Krishnan' });
      const orders = [
        await orderWith({ orderNumber: 'HK-PAY-2', status: 'delivered' }),
        await orderWith({ orderNumber: 'HK-PAY-3', status: 'delivered' }),
        await orderWith({ orderNumber: 'HK-PAY-4', status: 'delivered' }),
      ];
      await jobFor(orders[0]!.order, orders[0]!.vendors[0]!, { status: 'delivered', riderId: asha.riderId, totalPay: 25, deliveredAt: new Date('2026-01-07T09:00:00.000Z') });
      await jobFor(orders[1]!.order, orders[1]!.vendors[0]!, { status: 'delivered', riderId: asha.riderId, totalPay: 40, deliveredAt: new Date('2026-01-12T04:30:00.000Z') });
      await jobFor(orders[2]!.order, orders[2]!.vendors[0]!, { status: 'delivered', riderId: bala.riderId, totalPay: 10, deliveredAt: new Date('2026-01-08T04:00:00.000Z') });
      return { asha, bala };
    }

    const WEEK1 = { periodStart: '2026-01-05T00:00:00.000Z', periodEnd: '2026-01-11T23:59:59.999Z' };
    const WEEK1_AND_ONE_DAY = { periodStart: '2026-01-05T00:00:00.000Z', periodEnd: '2026-01-12T23:59:59.999Z' };
    const WEEK2 = { periodStart: '2026-01-12T00:00:00.000Z', periodEnd: '2026-01-18T23:59:59.999Z' };

    const generate = (finance: Actor, body: object, key?: string) => {
      const req = h.api().post(`${API_PREFIX}/admin/rider-payouts/generate`).set(auth(finance));
      return (key ? req.set('Idempotency-Key', key) : req).send(body);
    };
    const istToday = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const istDaysFromToday = (days: number) => new Date(Date.now() + 5.5 * 60 * 60 * 1000 + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    it('refuses a period whose last day is today, or still to come, with a sentence — and writes nothing', async () => {
      const { asha } = await twoRiders();
      const finance = await adminWith(['finance']);

      for (const lastDay of [istToday(), istDaysFromToday(1), istDaysFromToday(30)]) {
        const res = await generate(finance, { periodStart: '2026-01-05', periodEnd: lastDay }).expect(400);
        expect(errorOf(res).message).toMatch(/not over yet/i);
        expect(errorOf(res).message).toContain(istToday());
        expect(errorOf(res).message).toMatch(/end date before today/i);
      }
      // The panel's own spelling of "up to and including today" is refused too.
      await generate(finance, { periodStart: '2026-01-05T00:00:00.000Z', periodEnd: `${istToday()}T23:59:59.999Z` }).expect(400);

      expect(await h.prisma.riderPayout.count({ where: { riderId: asha.riderId } })).toBe(0);
    });

    it('accepts a period that ended yesterday (IST), the first day it may be cut', async () => {
      await twoRiders();
      const finance = await adminWith(['finance']);

      const res = await generate(finance, { periodStart: '2026-01-05', periodEnd: istDaysFromToday(-1) }).expect(201);

      expect(res.body.items).toHaveLength(2); // every delivery in the window, both riders
    });

    it('cuts a finished week with hand-computed amounts: Asha ₹25, Bala ₹10 — and Monday’s ₹40 belongs to the next week', async () => {
      const { asha, bala } = await twoRiders();
      const finance = await adminWith(['finance']);

      const res = await generate(finance, WEEK1).expect(201);

      expect(res.body.skipped).toEqual([]);
      const byRider = Object.fromEntries(res.body.items.map((i: { riderId: string }) => [i.riderId, i]));
      expect(byRider[asha.riderId]).toMatchObject({ earnings: 25, cashDeducted: 0, net: 25, status: 'pending', periodStart: '2026-01-05', periodEnd: '2026-01-11' });
      expect(byRider[asha.riderId].rider).toMatchObject({ id: asha.riderId, fullName: 'Asha Verma' });
      expect(byRider[bala.riderId]).toMatchObject({ earnings: 10, net: 10 });
    });

    it('a rider with a paid payout for 5–11 Jan is SKIPPED for 5–12 Jan (overlaps_existing) — 14–20 then 14–21 must not pay 14–20 twice — while the next week is a different set of days and is cut', async () => {
      const { asha, bala } = await twoRiders();
      const finance = await adminWith(['finance']);

      const first = await generate(finance, WEEK1).expect(201);
      const ashaPayout = first.body.items.find((i: { riderId: string }) => i.riderId === asha.riderId);
      await h.api().post(`${API_PREFIX}/admin/rider-payouts/${ashaPayout.id}/pay`).set(auth(finance)).send({ reference: 'UTR-1' }).expect(201);
      // Bala's stays pending: a pending payout claims its days too.

      const overlapping = await generate(finance, WEEK1_AND_ONE_DAY).expect(201);
      expect(overlapping.body.items).toEqual([]);
      expect(overlapping.body.skipped).toEqual([
        { riderId: asha.riderId, riderName: 'Asha Verma', reason: 'overlaps_existing' },
        { riderId: bala.riderId, riderName: 'Bala Krishnan', reason: 'overlaps_existing' },
      ].sort((a, b) => a.riderId.localeCompare(b.riderId)));
      // Nothing was written: still exactly the two payouts from the first cut.
      expect(await h.prisma.riderPayout.count()).toBe(2);

      // The following week starts the millisecond after this one ends — no shared day.
      const next = await generate(finance, WEEK2).expect(201);
      expect(next.body.skipped).toEqual([]);
      expect(next.body.items).toHaveLength(1); // only Asha delivered that week
      expect(next.body.items[0]).toMatchObject({ riderId: asha.riderId, earnings: 40, net: 40, periodStart: '2026-01-12', periodEnd: '2026-01-18' });
    });

    it('an exact repeat is skipped as already_generated — not as an overlap — and writes nothing, whatever key it comes with', async () => {
      const { asha, bala } = await twoRiders();
      const finance = await adminWith(['finance']);
      await generate(finance, WEEK1, 'key-a').expect(201);

      const again = await generate(finance, WEEK1, 'key-b').expect(201);

      expect(again.body.items).toEqual([]);
      expect(again.body.skipped.map((s: { reason: string }) => s.reason)).toEqual(['already_generated', 'already_generated']);
      expect(again.body.skipped.map((s: { riderId: string }) => s.riderId).sort()).toEqual([asha.riderId, bala.riderId].sort());
      expect(await h.prisma.riderPayout.count()).toBe(2);
    });

    it('the same Idempotency-Key replays the very same answer, skipped list included', async () => {
      await twoRiders();
      const finance = await adminWith(['finance']);

      const first = await generate(finance, WEEK1, 'same-key').expect(201);
      const replay = await generate(finance, WEEK1, 'same-key').expect(201);

      expect(replay.body).toEqual(first.body);
      expect(await h.prisma.riderPayout.count()).toBe(2);
    });

    it('a REJECTED payout does not block an overlapping different period — its days were never paid — but its exact period stays taken', async () => {
      const { asha, bala } = await twoRiders();
      const finance = await adminWith(['finance']);
      const first = await generate(finance, WEEK1).expect(201);
      const ashaPayout = first.body.items.find((i: { riderId: string }) => i.riderId === asha.riderId);
      const balaPayout = first.body.items.find((i: { riderId: string }) => i.riderId === bala.riderId);
      await h.api().post(`${API_PREFIX}/admin/rider-payouts/${ashaPayout.id}/pay`).set(auth(finance)).send({ reference: 'UTR-1' }).expect(201);
      await h.api().post(`${API_PREFIX}/admin/rider-payouts/${balaPayout.id}/reject`).set(auth(finance)).send({ reason: 'Wrong bank details' }).expect(201);

      // 5–12 Jan: Asha's paid payout overlaps (skipped); Bala's rejected one claims nothing, so Bala is cut — for his Thursday ₹10.
      const wider = await generate(finance, WEEK1_AND_ONE_DAY).expect(201);
      expect(wider.body.skipped).toEqual([{ riderId: asha.riderId, riderName: 'Asha Verma', reason: 'overlaps_existing' }]);
      expect(wider.body.items).toHaveLength(1);
      expect(wider.body.items[0]).toMatchObject({ riderId: bala.riderId, earnings: 10, net: 10, periodStart: '2026-01-05', periodEnd: '2026-01-12' });

      // The exact rejected period is still occupied by the unique key: skipped as already_generated, not regenerated.
      const exact = await generate(finance, WEEK1).expect(201);
      expect(exact.body.skipped.find((s: { riderId: string }) => s.riderId === bala.riderId)).toMatchObject({ reason: 'already_generated' });
    });

    it('two admins cutting overlapping periods at the same moment pay a rider once: exactly one payout exists afterwards', async () => {
      const { asha } = await twoRiders();
      const finance = await adminWith(['finance']);
      const other = await adminWith(['finance']);

      const [a, b] = await Promise.all([
        generate(finance, WEEK1_AND_ONE_DAY, 'race-a'),
        generate(other, WEEK1, 'race-b'),
      ]);
      expect([a.status, b.status]).toEqual([201, 201]);

      // Whichever committed first owns Asha's days; the other saw it and left her out.
      expect(await h.prisma.riderPayout.count({ where: { riderId: asha.riderId } })).toBe(1);
      const skippedForAsha = [...a.body.skipped, ...b.body.skipped].filter((s: { riderId: string }) => s.riderId === asha.riderId);
      expect(skippedForAsha).toHaveLength(1);
      expect(skippedForAsha[0].reason).toBe('overlaps_existing');
    });

    it('is audited with the count and who was skipped and why', async () => {
      const { asha } = await twoRiders();
      const finance = await adminWith(['finance']);
      await generate(finance, WEEK1).expect(201);
      await generate(finance, WEEK1).expect(201);

      const rows = await h.prisma.adminAuditLog.findMany({ where: { action: 'rider_payout.generate' }, orderBy: { createdAt: 'asc' } });
      expect(rows).toHaveLength(2);
      expect(rows[0]!.metadata).toMatchObject({ count: 2, skipped: [] });
      expect((rows[1]!.metadata as { count: number }).count).toBe(0);
      expect((rows[1]!.metadata as { skipped: { riderId: string; reason: string }[] }).skipped).toContainEqual({ riderId: asha.riderId, reason: 'already_generated' });
    });

    it('cuts a payout for a SUSPENDED and a DEACTIVATED rider too, with the cash they owe netted off — earned wages and cash debt are not lost to a status change', async () => {
      // Sam: ₹3,000 delivered Wed 7 Jan and ₹500 of COD cash still on the ledger, then suspended.
      // Dee: ₹40 delivered Thu 8 Jan, no cash owed, then deactivated the morning after the week closed.
      const sam = await plainRider({ status: 'suspended', fullName: 'Sam Suspended' });
      const dee = await plainRider({ status: 'deactivated', fullName: 'Dee Deactivated' });
      const orders = [await orderWith({ orderNumber: 'HK-PAY-S1', status: 'delivered' }), await orderWith({ orderNumber: 'HK-PAY-D1', status: 'delivered' })];
      await jobFor(orders[0]!.order, orders[0]!.vendors[0]!, { status: 'delivered', riderId: sam.riderId, totalPay: 3000, deliveredAt: new Date('2026-01-07T09:00:00.000Z') });
      await jobFor(orders[1]!.order, orders[1]!.vendors[0]!, { status: 'delivered', riderId: dee.riderId, totalPay: 40, deliveredAt: new Date('2026-01-08T04:00:00.000Z') });
      await h.prisma.riderCashEntry.create({ data: { riderId: sam.riderId, type: 'cod_collected', amount: 500, note: 'COD collected' } });
      const finance = await adminWith(['finance']);

      const res = await generate(finance, WEEK1).expect(201);

      // Deduct mode, the default: the whole ₹500 comes out of Sam's ₹3,000 (₹2,500 net); Dee owes nothing, so her ₹40 is paid whole.
      const byRider = new Map<string, { earnings: number; cashDeducted: number; net: number }>(res.body.items.map((i: { riderId: string; earnings: number; cashDeducted: number; net: number }) => [i.riderId, i]));
      expect(byRider.size).toBe(2);
      expect(byRider.get(sam.riderId)).toMatchObject({ earnings: 3000, cashDeducted: 500, net: 2500 });
      expect(byRider.get(dee.riderId)).toMatchObject({ earnings: 40, cashDeducted: 0, net: 40 });
      expect(res.body.skipped).toEqual([]);

      // The deduction landed on Sam's ledger: ₹500 collected, ₹500 deducted, nothing owed.
      const ledger = await h.prisma.riderCashEntry.aggregate({ where: { riderId: sam.riderId }, _sum: { amount: true } });
      expect(Number(ledger._sum.amount)).toBe(0);
    });

    it('does not read a rider who never rode: an applicant, one under review and a rejected one are not part of a payout run', async () => {
      const finance = await adminWith(['finance']);
      for (const status of ['applied', 'under_review', 'rejected'] as const) await plainRider({ status });
      await twoRiders();

      const res = await generate(finance, WEEK1).expect(201);

      expect(res.body.items).toHaveLength(2); // Asha and Bala, exactly as before
      expect(res.body.skipped).toEqual([]);
    });

    it('a one-day period sent as bare dates is that whole IST day: 2026-01-07 to 2026-01-07 cuts Asha’s ₹25 (14:30 IST on the 7th) and nobody else', async () => {
      const { asha } = await twoRiders();
      const finance = await adminWith(['finance']);

      const res = await generate(finance, { periodStart: '2026-01-07', periodEnd: '2026-01-07' }).expect(201);

      // Bala's ₹10 is on the 8th and Asha's ₹40 on the 12th — neither is in that day.
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({ riderId: asha.riderId, earnings: 25, net: 25, periodStart: '2026-01-07', periodEnd: '2026-01-07' });
      expect(res.body.skipped).toEqual([]);
    });

    it('still refuses an end before its start, and two identical instants (an empty window), with the same sentence', async () => {
      await twoRiders();
      const finance = await adminWith(['finance']);

      const backwards = await generate(finance, { periodStart: '2026-01-08', periodEnd: '2026-01-07' }).expect(400);
      expect(errorOf(backwards).message).toMatch(/periodEnd must be after periodStart/);
      const empty = await generate(finance, { periodStart: '2026-01-07T10:00:00.000Z', periodEnd: '2026-01-07T10:00:00.000Z' }).expect(400);
      expect(errorOf(empty).message).toMatch(/periodEnd must be after periodStart/);
      expect(await h.prisma.riderPayout.count()).toBe(0);
    });
  });

  // ===================================================================
  // S-5 — the despatch queue
  // ===================================================================

  describe('GET /admin/deliveries — the four tabs, the order number, and needsHand', () => {
    async function queueFixture() {
      const jobs: Record<string, { id: string; orderNumber: string }> = {};
      const make = async (key: string, status: DeliveryJobStatus, otpAttempts = 0) => {
        const orderNumber = `HK-Q-${key}`;
        const { order, vendors } = await orderWith({ orderNumber, status: status === 'delivered' ? 'delivered' : 'placed' });
        const job = await jobFor(order, vendors[0]!, { status, otpAttempts, jobNumber: `HKD-${key}` });
        jobs[key] = { id: job.id, orderNumber };
      };
      await make('unassigned', 'unassigned');
      await make('offered', 'offered');
      await make('accepted', 'accepted');
      await make('drop-open', 'at_drop', 0);
      await make('drop-4', 'at_drop', 4);
      await make('drop-locked', 'at_drop', 5);
      await make('delivered', 'delivered');
      await make('failed', 'failed');
      await make('cancelled', 'cancelled');
      await make('returned', 'returned');
      return jobs;
    }

    // needs a hand: unassigned + failed + the ONE code-locked job (5 wrong guesses) = 3
    // active: offered + accepted + the two at the drop with the code still open (0 and 4 wrong guesses) = 4
    // delivered: 1; cancelled: cancelled + returned = 2.   3 + 4 + 1 + 2 = 10 jobs.
    const SUMMARY = { needsHand: 3, active: 4, delivered: 1, cancelled: 2 };
    const orderNumbersOf = (body: { items: { orderNumber: string }[] }) => body.items.map((i) => i.orderNumber).sort();

    it('every job appears in exactly one tab and the four counts add up to all of them', async () => {
      await queueFixture();
      const admin = await adminWith(['riders']);

      const all = await h.api().get(`${API_PREFIX}/admin/deliveries`).set(auth(admin)).expect(200);
      expect(all.body.total).toBe(10);
      expect(all.body.summary).toEqual(SUMMARY);

      const seen: string[] = [];
      for (const [group, expected] of [['needs_hand', 3], ['active', 4], ['delivered', 1], ['cancelled', 2]] as const) {
        const res = await h.api().get(`${API_PREFIX}/admin/deliveries?group=${group}`).set(auth(admin)).expect(200);
        expect(res.body.total).toBe(expected);
        expect(res.body.summary).toEqual(SUMMARY); // the same four numbers on every tab
        seen.push(...res.body.items.map((i: { id: string }) => i.id));
      }
      expect(new Set(seen).size).toBe(10);
    });

    it('the "needs a hand" tab holds an unassigned job, a failed one and a code-locked one at the drop — and nothing else', async () => {
      const jobs = await queueFixture();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/deliveries?group=needs_hand`).set(auth(admin)).expect(200);

      expect(orderNumbersOf(res.body)).toEqual([jobs.failed!.orderNumber, jobs['drop-locked']!.orderNumber, jobs.unassigned!.orderNumber].sort());
      expect(res.body.items.every((i: { needsHand: boolean }) => i.needsHand)).toBe(true);
    });

    it('a job at the drop with 4 wrong codes is active and not flagged; with 5 it is locked and flagged — the row and the tab agree', async () => {
      const jobs = await queueFixture();
      const admin = await adminWith(['riders']);

      const active = await h.api().get(`${API_PREFIX}/admin/deliveries?group=active`).set(auth(admin)).expect(200);
      expect(orderNumbersOf(active.body)).toEqual([jobs.accepted!.orderNumber, jobs['drop-4']!.orderNumber, jobs['drop-open']!.orderNumber, jobs.offered!.orderNumber].sort());
      expect(active.body.items.every((i: { needsHand: boolean }) => i.needsHand === false)).toBe(true);

      const all = await h.api().get(`${API_PREFIX}/admin/deliveries?pageSize=100`).set(auth(admin)).expect(200);
      const flagged = all.body.items.filter((i: { needsHand: boolean }) => i.needsHand).map((i: { orderNumber: string }) => i.orderNumber).sort();
      expect(flagged).toEqual([jobs.failed!.orderNumber, jobs['drop-locked']!.orderNumber, jobs.unassigned!.orderNumber].sort());
    });

    it('a returned parcel is with the cancelled ones — ended without a delivery — so no job is stranded outside the tabs', async () => {
      const jobs = await queueFixture();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/deliveries?group=cancelled`).set(auth(admin)).expect(200);
      expect(orderNumbersOf(res.body)).toEqual([jobs.cancelled!.orderNumber, jobs.returned!.orderNumber].sort());
    });

    it('`group` wins over `status`; `status` alone still works; a made-up group is a 400', async () => {
      const jobs = await queueFixture();
      const admin = await adminWith(['riders']);

      const both = await h.api().get(`${API_PREFIX}/admin/deliveries?group=delivered&status=failed`).set(auth(admin)).expect(200);
      expect(orderNumbersOf(both.body)).toEqual([jobs.delivered!.orderNumber]);

      const statusOnly = await h.api().get(`${API_PREFIX}/admin/deliveries?status=failed`).set(auth(admin)).expect(200);
      expect(orderNumbersOf(statusOnly.body)).toEqual([jobs.failed!.orderNumber]);

      await h.api().get(`${API_PREFIX}/admin/deliveries?group=everything`).set(auth(admin)).expect(400);
    });

    it('the detail carries the order number too', async () => {
      const jobs = await queueFixture();
      const admin = await adminWith(['riders']);

      const detail = await h.api().get(`${API_PREFIX}/admin/deliveries/${jobs.unassigned!.id}`).set(auth(admin)).expect(200);

      expect(detail.body.orderNumber).toBe('HK-Q-unassigned');
    });
  });

  describe('POST /admin/deliveries — by order number, for live orders only', () => {
    const create = (admin: Actor, body: object) => h.api().post(`${API_PREFIX}/admin/deliveries`).set(auth(admin)).send(body);

    it('finds the order by its number — typed in any case — and dispatches its only kitchen with no vendorId', async () => {
      const { order, vendors } = await orderWith({ orderNumber: 'HK7001' });
      const admin = await adminWith(['orders']);

      const res = await create(admin, { orderNumber: ' hk7001 ' }).expect(201);

      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({ orderId: order.id, orderNumber: 'HK7001', vendor: { id: vendors[0]!.id } });
      expect(await h.prisma.deliveryJob.count({ where: { orderId: order.id } })).toBe(1);

      // The audit row names the number an operator can recognise.
      const audit = await h.prisma.adminAuditLog.findFirstOrThrow({ where: { action: 'delivery.create' } });
      expect(audit.metadata).toMatchObject({ orderId: order.id, orderNumber: 'HK7001', vendorId: vendors[0]!.id });
    });

    it('still takes an order id and a vendor id, exactly as before', async () => {
      const { order, vendors } = await orderWith({ orderNumber: 'HK7002' });
      const admin = await adminWith(['orders']);

      const res = await create(admin, { orderId: order.id, vendorId: vendors[0]!.id }).expect(201);
      expect(res.body[0]).toMatchObject({ orderNumber: 'HK7002' });
    });

    it('naming the order twice, or not at all, is a 400 that says how to name it; an unknown number is a 404', async () => {
      const { order } = await orderWith({ orderNumber: 'HK7003' });
      const admin = await adminWith(['orders']);

      const both = await create(admin, { orderId: order.id, orderNumber: 'HK7003' }).expect(400);
      expect(errorOf(both).message).toMatch(/not both/i);

      const neither = await create(admin, {}).expect(400);
      expect(errorOf(neither).message).toMatch(/order number/i);

      const unknown = await create(admin, { orderNumber: 'HK9999' }).expect(404);
      expect(errorOf(unknown).message).toMatch(/no order has that number/i);
      expect(await h.prisma.deliveryJob.count()).toBe(0);
    });

    it.each([
      ['cancelled', /was cancelled/],
      ['pending_payment', /has not been paid yet/],
      ['delivered', /already been delivered/],
      ['returned', /was returned/],
    ] as const)('refuses an order that is %s, with a sentence saying so, and creates no job', async (status, sentence) => {
      const { order } = await orderWith({ orderNumber: `HK-DEAD-${status}`, status });
      const admin = await adminWith(['orders']);

      const res = await create(admin, { orderNumber: `HK-DEAD-${status}` }).expect(409);

      expect(errorOf(res).message).toContain(`HK-DEAD-${status}`);
      expect(errorOf(res).message).toMatch(sentence);
      expect(errorOf(res).message).toMatch(/placed, confirmed, packed or shipped/);
      expect(await h.prisma.deliveryJob.count({ where: { orderId: order.id } })).toBe(0);
    });

    it.each(['placed', 'confirmed', 'packed', 'shipped'] as const)('accepts an order that is %s', async (status) => {
      await orderWith({ orderNumber: `HK-LIVE-${status}`, status });
      const admin = await adminWith(['orders']);

      await create(admin, { orderNumber: `HK-LIVE-${status}` }).expect(201);
    });

    it('an abandoned order (taken back into the basket) is cancelled, so it cannot be dispatched', async () => {
      const { order } = await orderWith({ orderNumber: 'HK-ABANDONED', status: 'cancelled' });
      await h.prisma.order.update({ where: { id: order.id }, data: { abandonedAt: new Date(), cancelledAt: new Date() } });
      const admin = await adminWith(['orders']);

      await create(admin, { orderNumber: 'HK-ABANDONED' }).expect(409);
    });

    it('an order with two kitchens needs to be told which: the sentence names both, and no job is made', async () => {
      const { order, vendors } = await orderWith({ orderNumber: 'HK7004', kitchens: ['Amma Kitchen', 'Bake House'] });
      const admin = await adminWith(['orders']);

      const ambiguous = await create(admin, { orderNumber: 'HK7004' }).expect(400);
      expect(errorOf(ambiguous).message).toContain('HK7004');
      expect(errorOf(ambiguous).message).toContain('Amma Kitchen');
      expect(errorOf(ambiguous).message).toContain('Bake House');
      expect(errorOf(ambiguous).message).toMatch(/2 kitchens/);
      expect(await h.prisma.deliveryJob.count({ where: { orderId: order.id } })).toBe(0);

      // Saying which one dispatches that kitchen's parcel alone.
      const chosen = await create(admin, { orderNumber: 'HK7004', vendorId: vendors[1]!.id }).expect(201);
      expect(chosen.body).toHaveLength(1);
      expect(chosen.body[0].vendor.id).toBe(vendors[1]!.id);
      expect(await h.prisma.deliveryJob.count({ where: { orderId: order.id } })).toBe(1);
    });

    it('is still an orders-desk action: a riders-only admin is refused', async () => {
      await orderWith({ orderNumber: 'HK7005' });
      const ridersOnly = await adminWith(['riders']);
      await create(ridersOnly, { orderNumber: 'HK7005' }).expect(403);
    });

    it('a % or _ in the typed number is a character, not a wildcard: HK71% and HK710_ find nothing, so no rider is sent for an order nobody named', async () => {
      // Real orders that ILIKE 'HK71%' and ILIKE 'HK710_' would both match.
      await orderWith({ orderNumber: 'HK7101' });
      await orderWith({ orderNumber: 'HK7102' });
      const admin = await adminWith(['orders']);

      for (const typed of ['HK71%', 'HK710_', '%', 'HK7__1', 'HK71\\']) {
        const res = await create(admin, { orderNumber: typed }).expect(404);
        expect(errorOf(res).message).toMatch(/no order has that number/i);
      }
      expect(await h.prisma.deliveryJob.count()).toBe(0);

      // The real number, in any case, still resolves.
      await create(admin, { orderNumber: 'hk7102' }).expect(201);
      expect(await h.prisma.deliveryJob.count()).toBe(1);
    });

    it.each(['cancelled', 'failed', 'returned', 'delivered'] as const)(
      'refuses to hand back a %s job as though it were new: 409 naming the job, and no second job',
      async (status) => {
        const { order, vendors } = await orderWith({ orderNumber: `HK-ENDED-${status}` }); // the ORDER is still live; its parcel's job is not
        const dead = await jobFor(order, vendors[0]!, { status, jobNumber: `HKD-ENDED-${status}` });
        const admin = await adminWith(['orders']);

        const res = await create(admin, { orderNumber: `HK-ENDED-${status}` }).expect(409);

        expect(errorOf(res).message).toContain(`HKD-ENDED-${status}`);
        expect(errorOf(res).message).toMatch(/nothing was created/i);
        expect(await h.prisma.deliveryJob.count({ where: { orderId: order.id } })).toBe(1);
        expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: dead.id } })).status).toBe(status);
        // No "delivery.create" audit row for a job nobody created.
        expect(await h.prisma.adminAuditLog.count({ where: { action: 'delivery.create' } })).toBe(0);
      },
    );

    it('a LIVE existing job is still the idempotent answer: sending the same parcel again returns that job and makes no second', async () => {
      const { order, vendors } = await orderWith({ orderNumber: 'HK-AGAIN' });
      const live = await jobFor(order, vendors[0]!, { status: 'accepted', jobNumber: 'HKD-AGAIN' });
      const admin = await adminWith(['orders']);

      const res = await create(admin, { orderNumber: 'HK-AGAIN' }).expect(201);

      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({ id: live.id, jobNumber: 'HKD-AGAIN', status: 'accepted' });
      expect(await h.prisma.deliveryJob.count({ where: { orderId: order.id } })).toBe(1);
    });

    it('two dispatchers sending the same parcel at the same instant make ONE job — the order row is locked while its jobs are written', async () => {
      const { order, vendors } = await orderWith({ orderNumber: 'HK-RACE-JOB' });
      const admin = await adminWith(['orders']);

      const [a, b] = await Promise.all([
        create(admin, { orderNumber: 'HK-RACE-JOB' }),
        create(admin, { orderId: order.id, vendorId: vendors[0]!.id }),
      ]);

      expect([a.status, b.status]).toEqual([201, 201]);
      expect(a.body[0].id).toBe(b.body[0].id);
      expect(await h.prisma.deliveryJob.count({ where: { orderId: order.id } })).toBe(1);
    });

    it('DeliveryJobsService re-checks the order itself, under the lock: an order cancelled after the screen looked at it gets no job', async () => {
      const { order, vendors } = await orderWith({ orderNumber: 'HK-LATE-CANCEL', status: 'cancelled' });

      await expect(h.app.get(DeliveryJobsService).createForOrder(order.id, vendors[0]!.id)).rejects.toMatchObject({ status: 409 });

      expect(await h.prisma.deliveryJob.count({ where: { orderId: order.id } })).toBe(0);
    });
  });

  // ===================================================================
  // R4 round 3 — reassigning a job, and reading a live delivery code
  // ===================================================================

  describe('POST /admin/deliveries/:id/reassign — vet the target first, then move the job and its offer together', () => {
    const reassign = (admin: Actor, id: string, body: object) => h.api().post(`${API_PREFIX}/admin/deliveries/${id}/reassign`).set(auth(admin)).send(body);

    /** A job `offered` to `rider`, with the live offer behind it — the state the dispatcher leaves. */
    async function offeredJob(orderNumber: string, rider: { riderId: string }) {
      const { order, vendors } = await orderWith({ orderNumber });
      const job = await jobFor(order, vendors[0]!, { status: 'offered', jobNumber: `HKD-${orderNumber}` });
      const offer = await h.prisma.deliveryOffer.create({ data: { jobId: job.id, riderId: rider.riderId, expiresAt: new Date(Date.now() + 45_000) } });
      return { job, offer };
    }

    it.each([
      ['a suspended rider', async (): Promise<string> => (await plainRider({ status: 'suspended' })).riderId, /not an approved rider/],
      ['a rider id that does not exist', async (): Promise<string> => 'no-such-rider', /not an approved rider/],
    ] as const)('naming %s is a 400 that changes NOTHING: the live offer is still live and the job still offered — not stranded with no offer behind it', async (_name, target, sentence) => {
      const holder = await plainRider();
      const { job, offer } = await offeredJob('HK-RE-BAD', holder);
      const admin = await adminWith(['riders']);

      const res = await reassign(admin, job.id, { riderId: await target() }).expect(400);

      expect(errorOf(res).message).toMatch(sentence);
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('offered');
      expect((await h.prisma.deliveryOffer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe('offered');
      expect(await h.prisma.adminAuditLog.count({ where: { action: 'delivery.reassign' } })).toBe(0);
    });

    it('naming a rider who has asked to close their account is a 409, and changes nothing — a direct assignment must not put a job and COD cash in the hands the request promised were empty', async () => {
      const holder = await plainRider();
      const leaving = await plainRider({ status: 'approved', deletionRequestedAt: new Date() });
      const { job, offer } = await offeredJob('HK-RE-LEAVING', holder);
      const admin = await adminWith(['riders']);

      const res = await reassign(admin, job.id, { riderId: leaving.riderId }).expect(409);

      expect(errorOf(res).message).toMatch(/asked to close their account/i);
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('offered');
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).riderId).toBeNull();
      expect((await h.prisma.deliveryOffer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe('offered');
    });

    it('naming an approved rider withdraws the live offer and accepts the job for them, in one step, and audits it', async () => {
      const holder = await plainRider();
      const target = await plainRider({ fullName: 'Target Rider' });
      const { job, offer } = await offeredJob('HK-RE-OK', holder);
      const admin = await adminWith(['riders']);

      const res = await reassign(admin, job.id, { riderId: target.riderId }).expect(201);

      expect(res.body).toMatchObject({ id: job.id, status: 'accepted', rider: { id: target.riderId } });
      expect((await h.prisma.deliveryOffer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe('withdrawn');
      const audit = await h.prisma.adminAuditLog.findFirstOrThrow({ where: { action: 'delivery.reassign' } });
      expect(audit.metadata).toMatchObject({ riderId: target.riderId, from: 'offered' });
    });

    it('naming nobody withdraws the live offer and puts the job back to unassigned for the dispatcher', async () => {
      const holder = await plainRider();
      const { job, offer } = await offeredJob('HK-RE-NONE', holder);
      const admin = await adminWith(['riders']);

      const res = await reassign(admin, job.id, {}).expect(201);

      expect(res.body).toMatchObject({ id: job.id, status: 'unassigned' });
      expect((await h.prisma.deliveryOffer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe('withdrawn');
    });

    it('a job that has already been delivered cannot be reassigned, and its offer is untouched', async () => {
      const holder = await plainRider();
      const { order, vendors } = await orderWith({ orderNumber: 'HK-RE-DONE', status: 'delivered' });
      const job = await jobFor(order, vendors[0]!, { status: 'delivered', riderId: holder.riderId });
      const admin = await adminWith(['riders']);

      const res = await reassign(admin, job.id, { riderId: (await plainRider()).riderId }).expect(409);

      expect(errorOf(res).message).toMatch(/can no longer be reassigned/);
    });
  });

  describe('GET /admin/deliveries/:id — the delivery code is the buyer’s proof, so reading a live one leaves a row', () => {
    const auditRows = () => h.prisma.adminAuditLog.findMany({ where: { action: 'delivery.otp_view' }, orderBy: { createdAt: 'asc' } });

    it('records who read the code of an in-flight job, which job and at what stage — whichever status it is in', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);
      const made = [] as { id: string; status: DeliveryJobStatus }[];
      for (const status of ['unassigned', 'offered', 'accepted', 'picked_up'] as const) {
        const { order, vendors } = await orderWith({ orderNumber: `HK-OTP-${status}` });
        const job = await jobFor(order, vendors[0]!, { status, riderId: status === 'unassigned' ? null : rider.riderId, jobNumber: `HKD-OTP-${status}` });
        made.push({ id: job.id, status });
      }

      for (const { id } of made) {
        const res = await h.api().get(`${API_PREFIX}/admin/deliveries/${id}`).set(auth(admin)).expect(200);
        expect(res.body.deliveryOtp).toBe('4821'); // the projection still shows it, as the screen's "Show code" needs
      }

      const rows = await auditRows();
      expect(rows.map((r) => r.targetId)).toEqual(made.map((m) => m.id));
      expect(rows.every((r) => r.actorId === admin.userId && r.targetType === 'DeliveryJob')).toBe(true);
      expect(rows.map((r) => (r.metadata as { status: string }).status)).toEqual(['unassigned', 'offered', 'accepted', 'picked_up']);
    });

    it('records a code-locked job as locked, and does not record a finished job at all — once it is over the code proves nothing', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);
      const locked = await orderWith({ orderNumber: 'HK-OTP-LOCKED' });
      const lockedJob = await jobFor(locked.order, locked.vendors[0]!, { status: 'at_drop', otpAttempts: 5, riderId: rider.riderId });
      await h.api().get(`${API_PREFIX}/admin/deliveries/${lockedJob.id}`).set(auth(admin)).expect(200);
      expect((await auditRows())[0]!.metadata).toMatchObject({ status: 'at_drop', locked: true });

      for (const status of ['delivered', 'failed', 'cancelled', 'returned'] as const) {
        const { order, vendors } = await orderWith({ orderNumber: `HK-OTP-END-${status}` });
        const ended = await jobFor(order, vendors[0]!, { status, riderId: rider.riderId });
        await h.api().get(`${API_PREFIX}/admin/deliveries/${ended.id}`).set(auth(admin)).expect(200);
      }
      expect(await auditRows()).toHaveLength(1); // only the locked one
    });

    it('a mutation that answers with the fresh job records it too — dispatching by hand hands the admin the code in the response', async () => {
      const { order } = await orderWith({ orderNumber: 'HK-OTP-CREATE' });
      const admin = await adminWith(['orders']);

      const res = await h.api().post(`${API_PREFIX}/admin/deliveries`).set(auth(admin)).send({ orderNumber: 'HK-OTP-CREATE' }).expect(201);

      const rows = await auditRows();
      expect(rows).toHaveLength(1);
      expect(rows[0]!).toMatchObject({ actorId: admin.userId, targetId: res.body[0].id });
      expect(res.body[0].orderId).toBe(order.id);
    });
  });

  // ===================================================================
  // R4 round 4 — cash on an admin override
  // ===================================================================

  describe('POST /admin/deliveries/:id/override-deliver — a COD job’s cash is decided, not skipped', () => {
    const override = (admin: Actor, id: string, body: object) => h.api().post(`${API_PREFIX}/admin/deliveries/${id}/override-deliver`).set(auth(admin)).send(body);
    const REASON = 'The buyer lost their phone, so the code was never read out; the kitchen confirmed by call.';
    const cashEntriesOf = (riderId: string) => h.prisma.riderCashEntry.findMany({ where: { riderId }, orderBy: { createdAt: 'asc' } });
    const overrideAudit = () => h.prisma.adminAuditLog.findMany({ where: { action: 'delivery.override_deliver' }, orderBy: { createdAt: 'asc' } });

    /** A code-locked COD job at the drop — the state an override is the only way out of. */
    async function lockedCodJob(orderNumber: string, riderId: string | null, codAmount: number | undefined) {
      const { order, vendors } = await orderWith({ orderNumber });
      return jobFor(order, vendors[0]!, { status: 'at_drop', otpAttempts: 5, riderId, codAmount, jobNumber: `HKD-${orderNumber}` });
    }

    it('a COD job with a rider needs an answer about the cash: without one it is a 400 that names the amount in rupees, and NOTHING changes — no status, no ledger row, no audit row', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);
      const job = await lockedCodJob('HK-COD-ASK', rider.riderId, 800);

      const res = await override(admin, job.id, { reason: REASON }).expect(400);

      expect(errorOf(res).message).toContain('₹800.00 to collect in cash');
      expect(errorOf(res).message).toContain('whether the rider collected the cash');
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('at_drop');
      expect(await cashEntriesOf(rider.riderId)).toHaveLength(0);
      expect(await overrideAudit()).toHaveLength(0);
    });

    it('cashCollected: true delivers the job and writes the rider’s cod_collected entry for exactly the COD amount — the balance is what the rider already owed plus it, and the rider sees the same number', async () => {
      const rider = await signedInRider();
      const admin = await adminWith(['riders']);
      // The rider already owed ₹150.50 from an earlier delivery.
      await h.prisma.riderCashEntry.create({ data: { riderId: rider.riderId, type: 'cod_collected', amount: 150.5 } });
      const job = await lockedCodJob('HK-COD-YES', rider.riderId, 800);

      const res = await override(admin, job.id, { reason: REASON, cashCollected: true }).expect(201);

      expect(res.body.status).toBe('delivered');
      const after = await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } });
      expect(after.status).toBe('delivered');
      expect(after.deliveredAt).not.toBeNull();

      const entries = await cashEntriesOf(rider.riderId);
      expect(entries).toHaveLength(2);
      const added = entries[1]!;
      expect(added).toMatchObject({ type: 'cod_collected', jobId: job.id, createdById: admin.userId });
      expect(Number(added.amount)).toBe(800);
      expect(added.note).toBe(`Collected on delivery of ${job.jobNumber} (admin override)`);

      // 150.50 + 800 = 950.50 owed — on the admin's rider screen and on the rider's own Cash screen.
      const detail = await h.api().get(`${API_PREFIX}/admin/riders/${rider.riderId}`).set(auth(admin)).expect(200);
      expect(detail.body.cashBalance).toBe(950.5);
      const own = await h.api().get(`${API_PREFIX}/rider/cash`).set(auth(rider.actor)).expect(200);
      expect(own.body.balance).toBe(950.5);

      // The deletion blocker now sees the money it used to read as 0.
      const ask = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(409);
      expect(errorOf(ask).message).toContain('₹950.50');

      const [row] = await overrideAudit();
      expect(row).toMatchObject({ actorId: admin.userId, targetId: job.id });
      expect(row!.metadata).toEqual({ reason: REASON, cashCollected: true, codAmount: 800 });
    });

    it('cashCollected: false delivers the job and writes NO entry — the cash was never collected, so nothing is owed — and the audit row says so', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);
      const job = await lockedCodJob('HK-COD-NO', rider.riderId, 800);

      await override(admin, job.id, { reason: REASON, cashCollected: false }).expect(201);

      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('delivered');
      expect(await cashEntriesOf(rider.riderId)).toHaveLength(0);
      const [row] = await overrideAudit();
      expect(row!.metadata).toEqual({ reason: REASON, cashCollected: false, codAmount: 800 });
    });

    it('the string "false" is false, not true (the M17 rule): a form or curl that stringifies its state must not write a ledger row for cash nobody collected — and a value that is not a boolean is a 400', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);
      const stringly = await lockedCodJob('HK-COD-STR', rider.riderId, 800);
      const garbage = await lockedCodJob('HK-COD-GARB', rider.riderId, 300);

      await override(admin, garbage.id, { reason: REASON, cashCollected: 'maybe' }).expect(400);
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: garbage.id } })).status).toBe('at_drop');

      await override(admin, stringly.id, { reason: REASON, cashCollected: 'false' }).expect(201);
      expect(await cashEntriesOf(rider.riderId)).toHaveLength(0);
    });

    it('a prepaid job (no COD amount) behaves exactly as before: cashCollected is optional and, when sent as false, ignored — delivered, no entry, and the audit row records "not applicable"', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);
      const omitted = await lockedCodJob('HK-PRE-1', rider.riderId, undefined);
      const falsy = await lockedCodJob('HK-PRE-2', rider.riderId, undefined);

      await override(admin, omitted.id, { reason: REASON }).expect(201);
      await override(admin, falsy.id, { reason: REASON, cashCollected: false }).expect(201);

      for (const job of [omitted, falsy]) {
        expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('delivered');
      }
      expect(await cashEntriesOf(rider.riderId)).toHaveLength(0);
      const rows = await overrideAudit();
      expect(rows.map((r) => r.metadata)).toEqual([
        { reason: REASON, cashCollected: null },
        { reason: REASON, cashCollected: null },
      ]);
      // The rider's delivered count was still recomputed, as before.
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).deliveredCount).toBe(2);
    });

    it('cashCollected: true on a job with no COD amount is a 400 ("There is no cash to record") — an operator who ticked a box expecting a ledger row is not told ok over nothing — and the job is unchanged', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);
      const job = await lockedCodJob('HK-PRE-TRUE', rider.riderId, undefined);

      const res = await override(admin, job.id, { reason: REASON, cashCollected: true }).expect(400);

      expect(errorOf(res).message).toContain('There is no cash to record');
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('at_drop');
      expect(await cashEntriesOf(rider.riderId)).toHaveLength(0);
      expect(await overrideAudit()).toHaveLength(0);
    });

    it('cashCollected: true on a COD job nobody was carrying is a 400 ("There is no rider to record it against"); with no rider there is also nobody to ask, so an override without the field still goes through', async () => {
      const admin = await adminWith(['riders']);
      const unassigned = await lockedCodJob('HK-COD-NORIDER', null, 800);

      const res = await override(admin, unassigned.id, { reason: REASON, cashCollected: true }).expect(400);
      expect(errorOf(res).message).toContain('There is no rider to record it against');
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: unassigned.id } })).status).toBe('at_drop');

      await override(admin, unassigned.id, { reason: REASON }).expect(201);
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: unassigned.id } })).status).toBe('delivered');
      expect(await h.prisma.riderCashEntry.count()).toBe(0);
      const rows = await overrideAudit();
      expect(rows[0]!.metadata).toEqual({ reason: REASON, cashCollected: null, codAmount: 800 });
    });

    it('a job that is already delivered is still a 409 first, whatever the cash field says — and writes no second entry', async () => {
      const rider = await plainRider();
      const admin = await adminWith(['riders']);
      const job = await lockedCodJob('HK-COD-TWICE', rider.riderId, 800);

      await override(admin, job.id, { reason: REASON, cashCollected: true }).expect(201);
      const again = await override(admin, job.id, { reason: REASON, cashCollected: true }).expect(409);

      expect(errorOf(again).message).toContain('already delivered');
      expect(await cashEntriesOf(rider.riderId)).toHaveLength(1);
    });

    it('two admins overriding the same COD job at the same instant write ONE ledger entry: the loser of the guarded flip rolls back, its cash row with it', async () => {
      const rider = await plainRider();
      const one = await adminWith(['riders']);
      const two = await adminWith(['riders']);
      const job = await lockedCodJob('HK-COD-RACE', rider.riderId, 800);

      const [a, b] = await Promise.all([
        override(one, job.id, { reason: REASON, cashCollected: true }),
        override(two, job.id, { reason: REASON, cashCollected: true }),
      ]);

      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const entries = await cashEntriesOf(rider.riderId);
      expect(entries).toHaveLength(1);
      expect(Number(entries[0]!.amount)).toBe(800);
      expect(await overrideAudit()).toHaveLength(1);
    });
  });

  // ===================================================================
  // S-6 — the rider contact settings
  // ===================================================================

  describe('PATCH /admin/settings — rider.supportPhone, rider.emergencyPhone, rider.companyUpiId', () => {
    const patch = (admin: Actor, body: object) => h.api().patch(`${API_PREFIX}/admin/settings`).set(auth(admin)).send(body);

    it('an admin sets them, they come back normalised, and the rider app’s own endpoints read the same values', async () => {
      // All three keys at once needs all three sections: settings, and the two
      // that own the deposit UPI id (finance) and the SOS number (riders).
      const settingsAdmin = await adminWith(['settings', 'finance', 'riders']);
      const rider = await signedInRider();

      const res = await patch(settingsAdmin, {
        'rider.supportPhone': '+91 1800-123-456',
        'rider.emergencyPhone': '+91 172 2700000',
        'rider.companyUpiId': ' homekrafted@okhdfcbank ',
      }).expect(200);

      expect(res.body).toMatchObject({
        'rider.supportPhone': '+911800123456',
        'rider.emergencyPhone': '+911722700000',
        'rider.companyUpiId': 'homekrafted@okhdfcbank',
      });
      const read = await h.api().get(`${API_PREFIX}/admin/settings`).set(auth(settingsAdmin)).expect(200);
      expect(read.body['rider.supportPhone']).toBe('+911800123456');

      const legal = await h.api().get(`${API_PREFIX}/rider/legal`).set(auth(rider.actor)).expect(200);
      expect(legal.body).toMatchObject({ supportPhone: '+911800123456', emergencyPhone: '+911722700000' });
      const cash = await h.api().get(`${API_PREFIX}/rider/cash`).set(auth(rider.actor)).expect(200);
      expect(cash.body.companyUpiId).toBe('homekrafted@okhdfcbank');
    });

    it('blank removes each one, and the app falls back: no support number, the emergency number 112, no UPI id', async () => {
      const settingsAdmin = await adminWith(['settings', 'finance', 'riders']);
      const rider = await signedInRider();
      await patch(settingsAdmin, { 'rider.supportPhone': '+911800123456', 'rider.emergencyPhone': '+911722700000', 'rider.companyUpiId': 'hk@ybl' }).expect(200);

      const res = await patch(settingsAdmin, { 'rider.supportPhone': '', 'rider.emergencyPhone': '  ', 'rider.companyUpiId': '' }).expect(200);
      expect(res.body).toMatchObject({ 'rider.supportPhone': '', 'rider.emergencyPhone': '', 'rider.companyUpiId': '' });

      const legal = await h.api().get(`${API_PREFIX}/rider/legal`).set(auth(rider.actor)).expect(200);
      expect(legal.body.supportPhone).toBeNull();
      expect(legal.body.emergencyPhone).toBe('112');
      const cash = await h.api().get(`${API_PREFIX}/rider/cash`).set(auth(rider.actor)).expect(200);
      expect(cash.body.companyUpiId).toBeNull();
    });

    it.each([
      ['rider.supportPhone', '9876543210', /international number/],
      ['rider.emergencyPhone', 'call the police', /international number/],
      ['rider.companyUpiId', 'homekrafted', /name@bank/],
    ] as const)('refuses %s = %j with a sentence saying what a good value looks like, and stores nothing', async (key, value, sentence) => {
      const settingsAdmin = await adminWith(['settings']);

      const res = await patch(settingsAdmin, { [key]: value }).expect(400);

      expect(errorOf(res).message).toMatch(sentence);
      expect(await h.prisma.platformSetting.count({ where: { key } })).toBe(0);
    });

    it.each(['rider.supportPhone', 'rider.emergencyPhone', 'rider.companyUpiId'] as const)(
      'a JSON null for %s is a 400 with the usual sentence — not a 500 from a TypeError — and stores nothing; blank, not null, is how one is removed',
      async (key) => {
        const settingsAdmin = await adminWith(['settings']);

        const res = await patch(settingsAdmin, { [key]: null }).expect(400);

        expect(errorOf(res).message).toMatch(/leave it blank/);
        expect(await h.prisma.platformSetting.count({ where: { key } })).toBe(0);
      },
    );

    it('changing the deposit UPI id needs finance and changing the SOS number needs riders, on top of settings — a settings-only admin cannot repoint where riders pay or whom the SOS button calls', async () => {
      const settingsOnly = await adminWith(['settings']);
      const rider = await signedInRider();
      const seed = await adminWith(['settings', 'finance', 'riders']);
      await patch(seed, { 'rider.companyUpiId': 'homekrafted@okhdfcbank', 'rider.emergencyPhone': '+911722700000', 'rider.supportPhone': '+911800123456' }).expect(200);

      const upi = await patch(settingsOnly, { 'rider.companyUpiId': 'attacker@ybl' }).expect(403);
      expect(errorOf(upi).message).toMatch(/finance/);
      const sos = await patch(settingsOnly, { 'rider.emergencyPhone': '+919999999999' }).expect(403);
      expect(errorOf(sos).message).toMatch(/riders/);

      // Nothing was stored, and what the rider's own screens read is untouched.
      const cash = await h.api().get(`${API_PREFIX}/rider/cash`).set(auth(rider.actor)).expect(200);
      expect(cash.body.companyUpiId).toBe('homekrafted@okhdfcbank');
      const legal = await h.api().get(`${API_PREFIX}/rider/legal`).set(auth(rider.actor)).expect(200);
      expect(legal.body.emergencyPhone).toBe('+911722700000');
      const audits = await h.prisma.adminAuditLog.findMany({ where: { action: 'platform_settings.update', actorId: settingsOnly.userId } });
      expect(audits).toEqual([]);

      // Holding the *other* section is no substitute for the right one.
      const financeOnly = await adminWith(['settings', 'finance']);
      await patch(financeOnly, { 'rider.emergencyPhone': '+919999999999' }).expect(403);
      const ridersOnly = await adminWith(['settings', 'riders']);
      await patch(ridersOnly, { 'rider.companyUpiId': 'attacker@ybl' }).expect(403);

      // The right section, with settings, is enough for its own key.
      await patch(financeOnly, { 'rider.companyUpiId': 'new@okhdfcbank' }).expect(200);
      await patch(ridersOnly, { 'rider.emergencyPhone': '+911722711111' }).expect(200);
      expect((await h.prisma.platformSetting.findUniqueOrThrow({ where: { key: 'rider.companyUpiId' } })).value).toBe('new@okhdfcbank');
      expect((await h.prisma.platformSetting.findUniqueOrThrow({ where: { key: 'rider.emergencyPhone' } })).value).toBe('+911722711111');
    });

    it('a settings-only admin still changes the support phone, and saves other settings with the rider values resent unchanged — only a real change to a guarded key asks for its section', async () => {
      const seed = await adminWith(['settings', 'finance', 'riders']);
      await patch(seed, { 'rider.companyUpiId': 'homekrafted@okhdfcbank', 'rider.emergencyPhone': '+911722700000' }).expect(200);

      const settingsOnly = await adminWith(['settings']);
      await patch(settingsOnly, { 'rider.supportPhone': '+911800999999' }).expect(200);
      const res = await patch(settingsOnly, {
        commissionPct: 11,
        'rider.companyUpiId': ' homekrafted@okhdfcbank ',
        'rider.emergencyPhone': '+91 172 2700000',
      }).expect(200);
      expect(res.body).toMatchObject({ commissionPct: 11, 'rider.companyUpiId': 'homekrafted@okhdfcbank', 'rider.emergencyPhone': '+911722700000' });
    });

    it('a refusal for lack of the section stores none of the patch: a commission change sent beside a forbidden UPI change is not half-applied', async () => {
      const settingsOnly = await adminWith(['settings']);
      const before = await h.prisma.platformSetting.findUnique({ where: { key: 'commissionPct' } });

      await patch(settingsOnly, { commissionPct: 9, 'rider.companyUpiId': 'attacker@ybl' }).expect(403);

      const after = await h.prisma.platformSetting.findUnique({ where: { key: 'commissionPct' } });
      expect(after?.value).toBe(before?.value);
      expect(await h.prisma.platformSetting.count({ where: { key: 'rider.companyUpiId' } })).toBe(0);
    });

    it('one bad value refuses the whole request: a good number sent beside it is not stored', async () => {
      const settingsAdmin = await adminWith(['settings']);

      await patch(settingsAdmin, { 'rider.supportPhone': '+911800123456', 'rider.companyUpiId': 'nope' }).expect(400);

      expect(await h.prisma.platformSetting.count({ where: { key: { startsWith: 'rider.' } } })).toBe(0);
    });

    it('a change is audited with what it was and what it became, and who made it', async () => {
      const settingsAdmin = await adminWith(['settings']);
      await patch(settingsAdmin, { 'rider.supportPhone': '+911800000001' }).expect(200);
      await patch(settingsAdmin, { 'rider.supportPhone': '+911800000002' }).expect(200);

      const rows = await h.prisma.adminAuditLog.findMany({ where: { action: 'platform_settings.update' }, orderBy: { createdAt: 'asc' } });
      expect(rows).toHaveLength(2);
      expect(rows[1]!.actorId).toBe(settingsAdmin.userId);
      const meta = rows[1]!.metadata as { before: Record<string, unknown>; after: Record<string, unknown> };
      expect(meta.before['rider.supportPhone']).toBe('+911800000001');
      expect(meta.after['rider.supportPhone']).toBe('+911800000002');
      const stored = await h.prisma.platformSetting.findUniqueOrThrow({ where: { key: 'rider.supportPhone' } });
      expect(stored.updatedBy).toBe(settingsAdmin.userId);
    });

    it('needs the settings scope, and an unknown rider.* key is still refused rather than stored', async () => {
      const notSettings = await adminWith(['riders', 'finance']);
      await patch(notSettings, { 'rider.supportPhone': '+911800123456' }).expect(403);

      const settingsAdmin = await adminWith(['settings']);
      await patch(settingsAdmin, { 'rider.basePay': '9999' }).expect(400); // a dispatch knob is not on this screen
      expect(await h.prisma.platformSetting.count({ where: { key: 'rider.basePay' } })).toBe(0);
    });

    it('is never on the public settings endpoint', async () => {
      const settingsAdmin = await adminWith(['settings']);
      await patch(settingsAdmin, { 'rider.supportPhone': '+911800123456' }).expect(200);

      const pub = await h.api().get(`${API_PREFIX}/settings/public`).expect(200);
      expect(JSON.stringify(pub.body)).not.toContain('1800123456');
      expect(Object.keys(pub.body).some((k) => k.startsWith('rider.'))).toBe(false);
    });
  });

  // ===================================================================
  // R4 round 3 — nothing that carries a person's details is left in a cache
  // ===================================================================

  describe('Cache-Control: no-store on the admin rider reads that carry personal details', () => {
    it('the rider list and detail (bank, PAN, licence, home address), the delivery detail (a buyer’s door), and the SOS, deposit and payout lists (names and phones) are all no-store', async () => {
      const rider = await plainRider({ fullName: 'Asha Verma' });
      const { order, vendors } = await orderWith({ orderNumber: 'HK-NOSTORE' });
      const job = await jobFor(order, vendors[0]!, { status: 'accepted', riderId: rider.riderId });
      const admin = await createActor(h, 'admin'); // every section, riders and finance included

      const urls = [
        `/admin/riders?status=all`,
        `/admin/riders/${rider.riderId}`,
        `/admin/riders/${rider.riderId}?reveal=bank`,
        `/admin/deliveries/${job.id}`,
        `/admin/sos`,
        `/admin/rider-deposits`,
        `/admin/rider-payouts`,
      ];
      for (const url of urls) {
        const res = await h.api().get(`${API_PREFIX}${url}`).set(auth(admin)).expect(200);
        expect([url, res.headers['cache-control']]).toEqual([url, 'no-store']);
      }
    });
  });

  // ===================================================================
  // S-7 — the location-ping purge
  // ===================================================================

  describe('the 30-day location-ping purge', () => {
    it('runs on its own timer with RIDER_DISPATCH_ENABLED off — the dispatch loop is not what keeps the privacy promise', () => {
      const dispatch = h.app.get(DispatchService);
      const retention = h.app.get(RiderLocationRetentionService);

      expect(dispatch.isEnabled()).toBe(false); // env.ts never sets the flag
      expect(retention.isScheduled()).toBe(true); // armed all the same
    });

    it('deletes only pings older than 30 days: 31 days and 30 days + 1 second go; exactly 30 days and 29 days stay', async () => {
      const rider = await plainRider();
      const now = new Date('2026-09-25T12:00:00.000Z');
      // now − 30 days = 2026-08-26T12:00:00Z (25 days back is 31 Aug, 5 more is 26 Aug).
      const ping = (recordedAt: string) => ({ riderId: rider.riderId, lat: PICKUP.lat, lng: PICKUP.lng, recordedAt: new Date(recordedAt) });
      await h.prisma.riderLocationPing.createMany({
        data: [
          ping('2026-08-25T12:00:00.000Z'), // 31 days old — deleted
          ping('2026-08-26T11:59:59.000Z'), // 30 days and 1 second — deleted
          ping('2026-08-26T12:00:00.000Z'), // exactly 30 days — kept
          ping('2026-08-27T12:00:00.000Z'), // 29 days — kept
          ping('2026-09-25T11:00:00.000Z'), // an hour ago — kept
        ],
      });

      const deleted = await h.app.get(RiderLocationRetentionService).purge(now);

      expect(deleted).toBe(2);
      const left = await h.prisma.riderLocationPing.findMany({ orderBy: { recordedAt: 'asc' } });
      expect(left.map((p) => p.recordedAt.toISOString())).toEqual([
        '2026-08-26T12:00:00.000Z',
        '2026-08-27T12:00:00.000Z',
        '2026-09-25T11:00:00.000Z',
      ]);
    });

    it('purging an empty table is a no-op that says 0', async () => {
      await expect(h.app.get(RiderLocationRetentionService).purge(new Date('2026-09-25T12:00:00.000Z'))).resolves.toBe(0);
    });
  });
});
