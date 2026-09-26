import { Logger } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RiderStatus } from '@prisma/client';
import { FcmClient, FcmMessage, FcmResult } from '../../src/rider/fcm.client';
import { DispatchService } from '../../src/rider/dispatch.service';
import { RiderPushService } from '../../src/rider/rider-push.service';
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

/** Sector 34, Chandigarh — `createKitchen`'s own default pickup point. */
const PICKUP = { lat: 30.7196, lng: 76.7601 };
const DROP = { lat: 30.7266, lng: 76.7554 };
/** Zirakpur — ~9 km from the pickup, so a rider there ranks after one standing at the kitchen. */
const FAR_AWAY = { lat: 30.6425, lng: 76.8173 };

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq += 1)}`;

/** A syntactically valid registration token (20–512 printable characters, no spaces) with a marker a leak can be searched for. */
const tokenFor = (label: string) => `TKN-${label}-${uniq()}-${'z'.repeat(40)}`;

/**
 * A stand-in for Google, bound at the module seam (`overrideProvider(FcmClient)`):
 * every message is recorded, and the answer is whatever the test says. The real
 * graph — dispatch, the admin services, Prisma, the guards — runs around it.
 */
class FakeFcm {
  sent: FcmMessage[] = [];
  behaviour: (message: FcmMessage) => FcmResult | Promise<FcmResult> = () => ({ ok: true });

  async onModuleInit(): Promise<void> {
    // The real client reads its key here; the fake has none.
  }

  async send(message: FcmMessage): Promise<FcmResult> {
    this.sent.push(message);
    return this.behaviour(message);
  }

  reset(): void {
    this.sent = [];
    this.behaviour = () => ({ ok: true });
  }

  tokens(): string[] {
    return this.sent.map((m) => m.token).sort();
  }
}

/**
 * R6a — push for riders, against a real Postgres, with a fake Google. What is under
 * test is what *this server* does around a push: which rider is told, when, what a
 * dead registration costs, and that nothing a push does can fail the thing it follows.
 * (`fcm.client.spec.ts` proves the client against a fake network with a real key.)
 *
 * The pushes are `void`ed — fire-and-forget after the commit — so an assertion that
 * something WAS sent waits for it, and one that nothing was sent lets the loop drain
 * first (`settle`) and, where it can, is made after a positive assertion in the same flow.
 */
describe('rider push (R6a)', () => {
  const fcm = new FakeFcm();
  let h: Harness;
  let dispatch: DispatchService;
  let push: RiderPushService;
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);

  beforeAll(async () => {
    h = await createHarness({ configure: (builder) => builder.overrideProvider(FcmClient).useValue(fcm) });
    dispatch = h.app.get(DispatchService);
    push = h.app.get(RiderPushService);
    process.on('unhandledRejection', onUnhandled);
  });

  afterAll(async () => {
    process.off('unhandledRejection', onUnhandled);
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    fcm.reset();
    unhandled.length = 0;
  });

  // -------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------

  async function waitFor(condition: () => boolean | Promise<boolean>, what: string, ms = 4000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < ms) {
      if (await condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`Timed out waiting for ${what}`);
  }

  /** Lets any fire-and-forget push still in flight finish, for the assertions that something was NOT sent. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 250));

  /** A shopper enrolled as a rider through the real route, then set to a status directly — the fixtures are not the subject. */
  async function rider(opts: { status?: RiderStatus; online?: boolean; at?: { lat: number; lng: number } } = {}) {
    const consumer = await createActor(h, 'consumer');
    const enrol = await h.api().post(`${API_PREFIX}/rider-enrolment`).set(auth(consumer)).send({}).expect(200);
    const row = await h.prisma.rider.findUniqueOrThrow({ where: { userId: consumer.userId } });
    const online = opts.online ?? false;
    await h.prisma.rider.update({
      where: { id: row.id },
      data: {
        status: opts.status ?? 'approved',
        fullName: 'Test Rider',
        approvedAt: new Date(),
        vehicleType: 'bicycle',
        isOnline: online,
        ...(online ? { onlineSince: new Date(), lastLat: opts.at?.lat ?? PICKUP.lat, lastLng: opts.at?.lng ?? PICKUP.lng, lastLocationAt: new Date() } : {}),
      },
    });
    return { actor: actorFromToken(enrol.body.accessToken as string), userId: consumer.userId, riderId: row.id };
  }

  const register = (actor: Actor, token: string, extra: Record<string, unknown> = {}) =>
    h.api().put(`${API_PREFIX}/rider/me/device`).set(auth(actor)).send({ token, platform: 'android', ...extra });

  const unregister = (actor: Actor, token: string) => h.api().post(`${API_PREFIX}/rider/me/device/unregister`).set(auth(actor)).send({ token });

  /** A device row directly (the routes are tested on their own); `ageMin` puts `lastSeenAt` that many minutes in the past. */
  async function device(riderId: string, label: string, ageMin = 0) {
    const token = tokenFor(label);
    await h.prisma.riderDevice.create({
      data: { riderId, token, platform: 'android', lastSeenAt: new Date(Date.now() - ageMin * 60_000) },
    });
    return token;
  }

  const devicesOf = async (riderId: string) => (await h.prisma.riderDevice.findMany({ where: { riderId }, select: { token: true } })).map((d) => d.token).sort();

  /** A buyer, a kitchen, an order and one delivery job in the given state. */
  async function job(riderId: string | null, status: 'unassigned' | 'offered' | 'accepted' | 'at_pickup' | 'picked_up' | 'at_drop', jobNumber = `HKD-260926-${uniq().toUpperCase().slice(-5)}`) {
    const { vendor } = await createKitchen(h, { lat: PICKUP.lat, lng: PICKUP.lng });
    const category = await createCategory(h);
    const buyer = await createActor(h, 'consumer');
    const address = await h.prisma.address.create({
      data: {
        userId: buyer.userId,
        label: 'Home',
        recipientName: 'BUYER-NAME-SECRET',
        phone: '9111222333',
        line1: 'BUYER-DOOR-SECRET 42',
        area: 'Sector 35',
        city: 'Chandigarh',
        state: 'Chandigarh',
        pincode: '160035',
        lat: DROP.lat,
        lng: DROP.lng,
      },
    });
    const product = await createProduct(h, vendor.id, category.id, { price: 500 });
    const order = await h.prisma.order.create({
      data: {
        orderNumber: `HK-T-${uniq()}`,
        userId: buyer.userId,
        status: 'placed',
        subtotal: 500,
        total: 500,
        paymentMethod: 'wallet',
        shippingAddressIds: [address.id],
        items: { create: [{ productId: product.id, name: product.name, quantity: 1, price: 500, addressId: address.id, sku: `sku-${uniq()}` }] },
      },
    });
    return h.prisma.deliveryJob.create({
      data: {
        jobNumber,
        orderId: order.id,
        vendorId: vendor.id,
        addressId: address.id,
        riderId,
        status,
        pickupLat: PICKUP.lat,
        pickupLng: PICKUP.lng,
        dropLat: DROP.lat,
        dropLng: DROP.lng,
        distanceKm: 2.4,
        deliveryOtp: '4821',
        basePay: 25,
        totalPay: 25,
      },
    });
  }

  // ===================================================================
  // PUT /rider/me/device · POST /rider/me/device/unregister
  // ===================================================================

  describe('registering a device', () => {
    it('answers { registered: true }, stores the row for the caller, and never returns the token', async () => {
      const r = await rider({ status: 'applied' });
      const token = tokenFor('first');

      const res = await register(r.actor, token, { appVersion: '1.4.2' }).expect(200);

      expect(res.body).toEqual({ registered: true });
      expect(JSON.stringify(res.body)).not.toContain(token);
      const rows = await h.prisma.riderDevice.findMany({ where: { riderId: r.riderId } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ token, platform: 'android', appVersion: '1.4.2', riderId: r.riderId });
    });

    it('works before approval, and for a rejected or deactivated rider — there is no status check, and registering is harmless (dispatch eligibility decides who is sent anything)', async () => {
      for (const status of ['applied', 'under_review', 'rejected', 'deactivated', 'suspended'] as RiderStatus[]) {
        const r = await rider({ status });
        await register(r.actor, tokenFor(status)).expect(200);
        expect(await devicesOf(r.riderId)).toHaveLength(1);
      }
    });

    it('refreshes an existing registration in place: one row, a later lastSeenAt, the new version, the original createdAt', async () => {
      const r = await rider();
      const token = tokenFor('refresh');
      await register(r.actor, token, { appVersion: '1.0.0' }).expect(200);
      const before = await h.prisma.riderDevice.findUniqueOrThrow({ where: { token } });
      await new Promise((resolve) => setTimeout(resolve, 15));

      await register(r.actor, token, { appVersion: '1.0.1' }).expect(200);

      const rows = await h.prisma.riderDevice.findMany({ where: { riderId: r.riderId } });
      expect(rows).toHaveLength(1);
      expect(rows[0].id).toBe(before.id);
      expect(rows[0].appVersion).toBe('1.0.1');
      expect(rows[0].createdAt.getTime()).toBe(before.createdAt.getTime());
      expect(rows[0].lastSeenAt.getTime()).toBeGreaterThan(before.lastSeenAt.getTime());
    });

    it('takes the appVersion as optional, and clears it when a later refresh sends none', async () => {
      const r = await rider();
      const token = tokenFor('version');
      await register(r.actor, token, { appVersion: '2.0.0' }).expect(200);
      await register(r.actor, token).expect(200);
      expect((await h.prisma.riderDevice.findUniqueOrThrow({ where: { token } })).appVersion).toBeNull();
    });

    it('a token another rider holds MOVES to the caller — 200, no 409 that reveals whose phone it was — and the first rider no longer has it', async () => {
      const first = await rider();
      const second = await rider();
      const token = tokenFor('shared-phone');
      await register(first.actor, token).expect(200);
      expect(await devicesOf(first.riderId)).toEqual([token]);

      const res = await register(second.actor, token).expect(200);

      expect(res.body).toEqual({ registered: true });
      expect(await devicesOf(second.riderId)).toEqual([token]);
      expect(await devicesOf(first.riderId)).toEqual([]);
      expect(await h.prisma.riderDevice.count({ where: { token } })).toBe(1);
    });

    it('holds at most five devices: the sixth registration evicts the one not seen for longest, and never the one just registered', async () => {
      const r = await rider();
      // Five held, seen 50, 40, 30, 20 and 10 minutes ago — the 50-minute one is the oldest.
      const t50 = await device(r.riderId, 'd50', 50);
      const t40 = await device(r.riderId, 'd40', 40);
      const t30 = await device(r.riderId, 'd30', 30);
      const t20 = await device(r.riderId, 'd20', 20);
      const t10 = await device(r.riderId, 'd10', 10);
      const sixth = tokenFor('sixth');

      await register(r.actor, sixth).expect(200);

      expect(await devicesOf(r.riderId)).toEqual([t40, t30, t20, t10, sixth].sort());
      expect(await devicesOf(r.riderId)).not.toContain(t50);
    });

    it('refreshing a device already held at the cap evicts nothing — a refresh does not grow the set', async () => {
      const r = await rider();
      const held = [await device(r.riderId, 'a', 50), await device(r.riderId, 'b', 40), await device(r.riderId, 'c', 30), await device(r.riderId, 'd', 20), await device(r.riderId, 'e', 10)];

      await register(r.actor, held[0]).expect(200); // the oldest, refreshed

      expect(await devicesOf(r.riderId)).toEqual([...held].sort());
      // ...and it is now the newest, so the next new registration evicts 'b' instead.
      await register(r.actor, tokenFor('new')).expect(200);
      expect(await devicesOf(r.riderId)).not.toContain(held[1]);
      expect(await devicesOf(r.riderId)).toContain(held[0]);
    });

    it('moving a token to a rider already at five evicts THEIR oldest, and the cap holds on both sides', async () => {
      const source = await rider();
      const target = await rider();
      const moving = await device(source.riderId, 'moving', 1);
      const held = [await device(target.riderId, 'a', 50), await device(target.riderId, 'b', 40), await device(target.riderId, 'c', 30), await device(target.riderId, 'd', 20), await device(target.riderId, 'e', 10)];

      await register(target.actor, moving).expect(200);

      expect(await devicesOf(target.riderId)).toEqual([held[1], held[2], held[3], held[4], moving].sort());
      expect(await devicesOf(source.riderId)).toEqual([]);
    });

    it('eight phones registering at once still leave five (a smoke test: the requests may or may not overlap — the lock itself is proved by the test below)', async () => {
      const r = await rider();
      const results = await Promise.all(Array.from({ length: 8 }, (_, i) => register(r.actor, tokenFor(`race${i}`))));

      expect(results.map((res) => res.status)).toEqual(Array(8).fill(200));
      expect(await h.prisma.riderDevice.count({ where: { riderId: r.riderId } })).toBe(5);
    });

    it('takes the rider-row lock: a registration WAITS behind another transaction holding that row, and completes once it lets go (the eight-at-once test above cannot prove this — the requests may simply not overlap)', async () => {
      const r = await rider();
      let release!: () => void;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let locked!: () => void;
      const isLocked = new Promise<void>((resolve) => {
        locked = resolve;
      });
      // Somebody else — an update to the rider row, a reassign, a deactivation — holds it. `FOR NO KEY UPDATE`
      // and not `FOR UPDATE` on purpose: inserting a `RiderDevice` takes a `FOR KEY SHARE` lock on its rider
      // through the foreign key, which `FOR UPDATE` blocks by itself — so with a stronger lock here the insert
      // would wait even if the service took no lock at all, and this test would prove nothing. This one blocks
      // only the service's own `FOR UPDATE`.
      const holder = h.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Rider" WHERE id = ${r.riderId} FOR NO KEY UPDATE`;
          locked();
          await released;
        },
        { timeout: 15_000 },
      );
      await isLocked;

      let finished = false;
      const registration = register(r.actor, tokenFor('waits')).then((res) => {
        finished = true;
        return res;
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(finished).toBe(false); // still waiting on the row
      expect(await h.prisma.riderDevice.count({ where: { riderId: r.riderId } })).toBe(0);

      release();
      await holder;
      const res = await registration;
      expect(res.status).toBe(200);
      expect(await h.prisma.riderDevice.count({ where: { riderId: r.riderId } })).toBe(1);
    });

    it.each([
      ['a token that is too short', { token: 'short', platform: 'android' }, /token must be 20 to 512 printable characters with no spaces/],
      ['a token with a space in it', { token: `${'a'.repeat(15)} ${'b'.repeat(15)}`, platform: 'android' }, /token must be 20 to 512 printable characters with no spaces/],
      ['a platform that is not android', { token: 'x'.repeat(30), platform: 'ios' }, /platform must be one of: android/],
      ['a missing platform', { token: 'x'.repeat(30) }, /platform must be one of: android/],
      ['a missing token', { platform: 'android' }, /token must be 20 to 512/],
      ['a version that is too long', { token: 'x'.repeat(30), platform: 'android', appVersion: 'v'.repeat(40) }, /appVersion must be 32 characters or fewer/],
      ['a field the app invented', { token: 'x'.repeat(30), platform: 'android', riderId: 'someone-else' }, /property riderId should not exist/],
    ])('refuses %s with a 400 sentence, and stores nothing', async (_name, body, sentence) => {
      const r = await rider();
      const res = await h.api().put(`${API_PREFIX}/rider/me/device`).set(auth(r.actor)).send(body).expect(400);

      expect(JSON.stringify(res.body)).toMatch(sentence);
      expect(await h.prisma.riderDevice.count()).toBe(0);
    });

    it('a 400 is the API’s ordinary envelope: a sentence under error.message', async () => {
      const r = await rider();
      const res = await h.api().put(`${API_PREFIX}/rider/me/device`).set(auth(r.actor)).send({ token: 'short', platform: 'android' }).expect(400);
      expect(errorOf(res).message).toMatch(/token must be 20 to 512 printable characters with no spaces/);
    });

    it('never echoes a refused token back in the 400', async () => {
      const r = await rider();
      const bad = `${tokenFor('echo')} with a space`;
      const res = await h.api().put(`${API_PREFIX}/rider/me/device`).set(auth(r.actor)).send({ token: bad, platform: 'android' }).expect(400);
      expect(JSON.stringify(res.body)).not.toContain('TKN-echo');
    });

    it('is a rider route: a shopper gets 403 and nobody signed in gets 401, on both routes', async () => {
      const shopper = await createActor(h, 'consumer');
      const token = tokenFor('nope');
      await register(shopper, token).expect(403);
      await unregister(shopper, token).expect(403);
      await h.api().put(`${API_PREFIX}/rider/me/device`).send({ token, platform: 'android' }).expect(401);
      await h.api().post(`${API_PREFIX}/rider/me/device/unregister`).send({ token }).expect(401);
      expect(await h.prisma.riderDevice.count()).toBe(0);
    });

    it('is limited per rider — thirty an hour across both routes, the thirty-first is a 429 — and another rider is untouched', async () => {
      const busy = await rider();
      const other = await rider();
      for (let i = 0; i < 30; i += 1) await register(busy.actor, tokenFor(`t${i}`)).expect(200);

      await register(busy.actor, tokenFor('over')).expect(429);
      await unregister(busy.actor, tokenFor('over')).expect(429); // the same budget, not one per route
      await register(other.actor, tokenFor('fine')).expect(200);
    });
  });

  describe('unregistering a device', () => {
    it('removes the caller’s own row ({ removed: true }), and says { removed: false } the second time', async () => {
      const r = await rider();
      const token = await device(r.riderId, 'mine');

      const first = await unregister(r.actor, token).expect(200);
      expect(first.body).toEqual({ removed: true });
      expect(await devicesOf(r.riderId)).toEqual([]);

      const again = await unregister(r.actor, token).expect(200);
      expect(again.body).toEqual({ removed: false });
    });

    it('answers { removed: false } for a token nobody registered', async () => {
      const r = await rider();
      const res = await unregister(r.actor, tokenFor('unknown')).expect(200);
      expect(res.body).toEqual({ removed: false });
    });

    it('removes only a row the CALLER holds: another rider’s token is { removed: false } and still registered', async () => {
      const mine = await rider();
      const theirs = await rider();
      const token = await device(theirs.riderId, 'theirs');

      const res = await unregister(mine.actor, token).expect(200);

      expect(res.body).toEqual({ removed: false });
      expect(await devicesOf(theirs.riderId)).toEqual([token]);
    });

    it('leaves the rider’s other devices alone', async () => {
      const r = await rider();
      const keep = await device(r.riderId, 'keep');
      const drop = await device(r.riderId, 'drop');
      await unregister(r.actor, drop).expect(200);
      expect(await devicesOf(r.riderId)).toEqual([keep]);
    });

    it('refuses a malformed token with the same sentence as registering', async () => {
      const r = await rider();
      const res = await h.api().post(`${API_PREFIX}/rider/me/device/unregister`).set(auth(r.actor)).send({ token: 'short' }).expect(400);
      expect(JSON.stringify(res.body)).toMatch(/token must be 20 to 512 printable characters/);
    });
  });

  // ===================================================================
  // The three pushes
  // ===================================================================

  describe('an offer (DispatchService.offerNext)', () => {
    it('sends exactly one push per device of the rider the offer went to — and none to anybody else’s', async () => {
      await h.prisma.platformSetting.create({ data: { key: 'rider.offerTimeoutSec', value: '30' } });
      const near = await rider({ online: true, at: PICKUP });
      const far = await rider({ online: true, at: FAR_AWAY });
      const nearA = await device(near.riderId, 'near-a');
      const nearB = await device(near.riderId, 'near-b');
      const farA = await device(far.riderId, 'far-a');
      const j = await job(null, 'unassigned');

      const result = await dispatch.tick(new Date());
      expect(result.offered).toBe(1);

      await waitFor(() => fcm.sent.length >= 2, 'both of the chosen rider’s devices to be pushed');
      await settle();
      const offer = await h.prisma.deliveryOffer.findFirstOrThrow({ where: { jobId: j.id } });
      expect(offer.riderId).toBe(near.riderId); // the nearest, as ever — ranking is untouched

      expect(fcm.sent).toHaveLength(2);
      expect(fcm.tokens()).toEqual([nearA, nearB].sort());
      expect(fcm.tokens()).not.toContain(farA);

      for (const message of fcm.sent) {
        expect(message.notification).toEqual({ title: 'New delivery offer', body: 'Open Homekrafted Rider to accept — you have 30 seconds.' });
        expect(message.data).toEqual({ type: 'offer', offerId: offer.id, expiresAt: offer.expiresAt.toISOString() });
        // 30 s offer timeout, sent within milliseconds of its creation: ceil(29.99…) = 30.
        expect(message.android).toEqual({ priority: 'HIGH', ttl: '30s', notification: { channel_id: 'offers', tag: offer.id } });
      }
    });

    it('does not push again on later ticks while the offer stands (no second offer is written, so nothing rings twice)', async () => {
      const r = await rider({ online: true });
      await device(r.riderId, 'once');
      await job(null, 'unassigned');

      await dispatch.tick(new Date());
      await waitFor(() => fcm.sent.length === 1, 'the offer push');
      await dispatch.tick(new Date());
      await dispatch.tick(new Date());
      await settle();

      expect(fcm.sent).toHaveLength(1);
    });

    it('still writes the offer for a rider with no registered device (the poll is their channel), and sends nothing', async () => {
      const r = await rider({ online: true });
      await job(null, 'unassigned');

      const result = await dispatch.tick(new Date());
      await settle();

      expect(result.offered).toBe(1);
      expect(await h.prisma.deliveryOffer.count({ where: { riderId: r.riderId } })).toBe(1);
      expect(fcm.sent).toHaveLength(0);
    });

    it('sends nothing when no rider can be offered the job (nobody online)', async () => {
      const r = await rider({ online: false });
      await device(r.riderId, 'offline');
      await job(null, 'unassigned');

      const result = await dispatch.tick(new Date());
      await settle();

      expect(result.offered).toBe(0);
      expect(fcm.sent).toHaveLength(0);
    });

    it('a transport that THROWS never fails the tick — the offer is written and the tick reports it — and leaves the device row alone', async () => {
      fcm.behaviour = () => {
        throw new Error('boom: connection reset');
      };
      const r = await rider({ online: true });
      const token = await device(r.riderId, 'throws');
      const j = await job(null, 'unassigned');

      const result = await dispatch.tick(new Date());
      await waitFor(() => fcm.sent.length === 1, 'the attempted push');
      await settle();

      expect(result).toMatchObject({ offered: 1 });
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: j.id } })).status).toBe('offered');
      expect(await devicesOf(r.riderId)).toEqual([token]);
      expect(unhandled).toEqual([]); // fire-and-forget is not allowed to leave a rejection behind
    });

    it('a transport that REJECTS asynchronously is swallowed the same way', async () => {
      fcm.behaviour = () => Promise.reject(new Error('socket hang up'));
      const r = await rider({ online: true });
      await device(r.riderId, 'rejects');
      await job(null, 'unassigned');

      const result = await dispatch.tick(new Date());
      await waitFor(() => fcm.sent.length === 1, 'the attempted push');
      await settle();

      expect(result.offered).toBe(1);
      expect(unhandled).toEqual([]);
    });
  });

  describe('what a dead or failing registration costs', () => {
    async function offerTo(deviceLabels: string[]) {
      const r = await rider({ online: true });
      const tokens: string[] = [];
      for (const label of deviceLabels) tokens.push(await device(r.riderId, label));
      await job(null, 'unassigned');
      await dispatch.tick(new Date());
      await waitFor(() => fcm.sent.length === deviceLabels.length, 'every device to be tried');
      await settle();
      return { r, tokens };
    }

    it('UNREGISTERED deletes only that device: the rider’s other phone stays, and was still pushed', async () => {
      fcm.behaviour = (m) => (m.token.includes('-dead-') ? { ok: false, reason: 'unregistered', status: 404 } : { ok: true });
      const { r, tokens } = await offerTo(['dead', 'alive']);

      expect(await devicesOf(r.riderId)).toEqual([tokens[1]]);
      expect(fcm.tokens()).toEqual([...tokens].sort()); // both were tried; only the dead one was dropped
    });

    it('an invalid token is deleted too', async () => {
      fcm.behaviour = (m) => (m.token.includes('-bad-') ? { ok: false, reason: 'invalid_token', status: 400 } : { ok: true });
      const { r, tokens } = await offerTo(['bad', 'fine']);
      expect(await devicesOf(r.riderId)).toEqual([tokens[1]]);
    });

    it.each(['auth', 'rate_limited', 'server', 'network', 'not_configured'] as const)('a "%s" answer is not a reason to forget a phone — the row stays for the next push', async (reason) => {
      fcm.behaviour = () => ({ ok: false, reason });
      const { r, tokens } = await offerTo(['stays']);
      expect(await devicesOf(r.riderId)).toEqual(tokens);
    });

    it('the dead device of one rider never touches another rider’s row for the same push', async () => {
      const dying = await rider({ online: true, at: PICKUP });
      const bystander = await rider({ online: true, at: FAR_AWAY });
      const dead = await device(dying.riderId, 'dead');
      const bystanderToken = await device(bystander.riderId, 'bystander');
      fcm.behaviour = () => ({ ok: false, reason: 'unregistered', status: 404 });
      await job(null, 'unassigned');

      await dispatch.tick(new Date());
      await waitFor(async () => (await devicesOf(dying.riderId)).length === 0, 'the dead device to be dropped');

      expect(await devicesOf(bystander.riderId)).toEqual([bystanderToken]);
      expect(fcm.tokens()).not.toContain(bystanderToken);
      expect(fcm.tokens()).toEqual([dead]);
    });
  });

  describe('a stale push is not sent (the service, called directly)', () => {
    it('an offer that has already expired is skipped — a ring must never arrive for something that can no longer be accepted', async () => {
      const r = await rider({ online: true });
      await device(r.riderId, 'expired');
      const j = await job(null, 'offered');
      const offer = await h.prisma.deliveryOffer.create({ data: { jobId: j.id, riderId: r.riderId, expiresAt: new Date(Date.now() - 1000) } });

      await push.notifyOffer(offer.id);
      expect(fcm.sent).toHaveLength(0);
    });

    it('an offer already answered is skipped', async () => {
      const r = await rider({ online: true });
      await device(r.riderId, 'declined');
      const j = await job(null, 'unassigned');
      const offer = await h.prisma.deliveryOffer.create({ data: { jobId: j.id, riderId: r.riderId, expiresAt: new Date(Date.now() + 40_000), status: 'declined' } });

      await push.notifyOffer(offer.id);
      expect(fcm.sent).toHaveLength(0);
    });

    it('an offer that does not exist is skipped without a throw', async () => {
      await expect(push.notifyOffer('no-such-offer')).resolves.toBeUndefined();
      expect(fcm.sent).toHaveLength(0);
    });

    it('a live offer is sent, with the ttl the seconds left on it (a 40 s offer, called 10 s late, is a 30 s ring)', async () => {
      const r = await rider({ online: true });
      await device(r.riderId, 'live');
      const j = await job(null, 'offered');
      const now = new Date('2026-09-26T12:00:10.000Z');
      const offer = await h.prisma.deliveryOffer.create({ data: { jobId: j.id, riderId: r.riderId, expiresAt: new Date('2026-09-26T12:00:40.000Z') } });

      await push.notifyOffer(offer.id, now);

      expect(fcm.sent).toHaveLength(1);
      expect(fcm.sent[0].android.ttl).toBe('30s');
      expect(fcm.sent[0].notification.body).toBe('Open Homekrafted Rider to accept — you have 30 seconds.');
    });

    it('an assignment or a cancellation for a job the named rider no longer holds is skipped', async () => {
      const first = await rider({ online: true });
      const second = await rider({ online: true });
      await device(first.riderId, 'first');
      await device(second.riderId, 'second');
      const j = await job(second.riderId, 'accepted'); // now second's

      await push.notifyAssigned(j.id, first.riderId);
      await push.notifyCancelled(j.id, first.riderId);
      expect(fcm.sent).toHaveLength(0);

      await push.notifyAssigned(j.id, second.riderId);
      expect(fcm.sent).toHaveLength(1);
    });
  });

  describe('an admin assigning a job (reassign)', () => {
    it('tells the rider it was handed to — job_assigned, with the job number, on that rider’s devices only', async () => {
      const admin = await createActor(h, 'admin');
      const target = await rider({ online: true });
      const bystander = await rider({ online: true });
      const t1 = await device(target.riderId, 't1');
      const t2 = await device(target.riderId, 't2');
      await device(bystander.riderId, 'bystander');
      const j = await job(null, 'unassigned', 'HKD-260926-AB123');

      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/reassign`).set(auth(admin)).send({ riderId: target.riderId }).expect(201);
      await waitFor(() => fcm.sent.length >= 2, 'the assignment push');
      await settle();

      expect(fcm.sent).toHaveLength(2);
      expect(fcm.tokens()).toEqual([t1, t2].sort());
      for (const message of fcm.sent) {
        expect(message.notification).toEqual({ title: 'A delivery was assigned to you', body: 'HKD-260926-AB123 — open the app for the pickup details.' });
        expect(message.data).toEqual({ type: 'job_assigned', jobId: j.id });
        expect(message.android).toEqual({ priority: 'HIGH', ttl: '600s', notification: { channel_id: 'offers', tag: j.id } });
      }
    });

    it('works with RIDER_DISPATCH_ENABLED off — the manual assignment IS the only way work reaches a rider (the flag is unset for this suite)', async () => {
      expect(dispatch.isEnabled()).toBe(false);
      const admin = await createActor(h, 'admin');
      const target = await rider();
      await device(target.riderId, 'manual');
      const j = await job(null, 'unassigned');

      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/reassign`).set(auth(admin)).send({ riderId: target.riderId }).expect(201);
      await waitFor(() => fcm.sent.length === 1, 'the assignment push');
    });

    it('a hand-back to the queue (no rider named) pushes nobody, and neither does a refused assignment', async () => {
      const admin = await createActor(h, 'admin');
      const held = await rider();
      await device(held.riderId, 'held');
      const notApproved = await rider({ status: 'suspended' });
      await device(notApproved.riderId, 'suspended');
      const j = await job(held.riderId, 'accepted');

      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/reassign`).set(auth(admin)).send({}).expect(201); // back to the queue
      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/reassign`).set(auth(admin)).send({ riderId: notApproved.riderId }).expect(400);
      await settle();

      expect(fcm.sent).toHaveLength(0);
    });

    it('a failing transport never fails the reassign: the job is the rider’s and the admin got their 201', async () => {
      fcm.behaviour = () => {
        throw new Error('boom');
      };
      const admin = await createActor(h, 'admin');
      const target = await rider();
      await device(target.riderId, 'boom');
      const j = await job(null, 'unassigned');

      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/reassign`).set(auth(admin)).send({ riderId: target.riderId }).expect(201);
      await waitFor(() => fcm.sent.length === 1, 'the attempted push');
      await settle();

      const row = await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: j.id } });
      expect(row).toMatchObject({ status: 'accepted', riderId: target.riderId });
      expect(unhandled).toEqual([]);
    });
  });

  describe('an admin cancelling a job (cancel)', () => {
    it.each(['accepted', 'at_pickup', 'picked_up', 'at_drop'] as const)('a job the rider is carrying (%s) → job_cancelled to that rider’s devices', async (status) => {
      const admin = await createActor(h, 'admin');
      const carrier = await rider();
      const bystander = await rider();
      const token = await device(carrier.riderId, 'carrier');
      await device(bystander.riderId, 'bystander');
      const j = await job(carrier.riderId, status, 'HKD-260926-CX999');

      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/cancel`).set(auth(admin)).send({ reason: 'Buyer cancelled the order' }).expect(201);
      await waitFor(() => fcm.sent.length >= 1, 'the cancellation push');
      await settle();

      expect(fcm.sent).toHaveLength(1);
      expect(fcm.sent[0].token).toBe(token);
      expect(fcm.sent[0].notification).toEqual({ title: 'Delivery cancelled', body: 'HKD-260926-CX999 was cancelled. Open the app.' });
      expect(fcm.sent[0].data).toEqual({ type: 'job_cancelled', jobId: j.id });
      expect(fcm.sent[0].android).toEqual({ priority: 'HIGH', ttl: '600s', notification: { channel_id: 'offers', tag: j.id } });
      // The admin's reason is theirs and the buyer's: it is nowhere in what a lock screen shows.
      expect(JSON.stringify(fcm.sent[0])).not.toContain('Buyer cancelled');
    });

    it('a job nobody holds (unassigned, or only offered) has nobody to tell: nothing is sent — and the next held cancel still is', async () => {
      const admin = await createActor(h, 'admin');
      const r = await rider();
      const token = await device(r.riderId, 'r');
      const unassigned = await job(null, 'unassigned');
      const offered = await job(null, 'offered');
      const held = await job(r.riderId, 'accepted');

      await h.api().post(`${API_PREFIX}/admin/deliveries/${unassigned.id}/cancel`).set(auth(admin)).send({ reason: 'Not needed' }).expect(201);
      await h.api().post(`${API_PREFIX}/admin/deliveries/${offered.id}/cancel`).set(auth(admin)).send({ reason: 'Not needed' }).expect(201);
      await settle();
      expect(fcm.sent).toHaveLength(0);

      await h.api().post(`${API_PREFIX}/admin/deliveries/${held.id}/cancel`).set(auth(admin)).send({ reason: 'Not needed' }).expect(201);
      await waitFor(() => fcm.sent.length === 1, 'the held job’s push');
      expect(fcm.sent[0].data).toEqual({ type: 'job_cancelled', jobId: held.id });
      expect(fcm.sent[0].token).toBe(token);
    });

    it('a job the rider has already closed out (failed, or returned) still has their id on it but is not being carried — cancelling it does not announce a cancellation', async () => {
      const admin = await createActor(h, 'admin');
      const r = await rider();
      await device(r.riderId, 'closed-out');
      const failed = await job(r.riderId, 'accepted');
      await h.prisma.deliveryJob.update({ where: { id: failed.id }, data: { status: 'failed', failureReason: 'Buyer not at home' } });
      const held = await job(r.riderId, 'accepted');

      await h.api().post(`${API_PREFIX}/admin/deliveries/${failed.id}/cancel`).set(auth(admin)).send({ reason: 'Housekeeping' }).expect(201);
      await settle();
      expect(fcm.sent).toHaveLength(0);

      // ...whereas the same rider's genuinely carried job is announced.
      await h.api().post(`${API_PREFIX}/admin/deliveries/${held.id}/cancel`).set(auth(admin)).send({ reason: 'Buyer cancelled' }).expect(201);
      await waitFor(() => fcm.sent.length === 1, 'the carried job’s push');
      expect(fcm.sent[0].data.jobId).toBe(held.id);
    });

    it('a refused cancel (already delivered or cancelled) sends nothing', async () => {
      const admin = await createActor(h, 'admin');
      const r = await rider();
      await device(r.riderId, 'r');
      const j = await job(r.riderId, 'accepted');
      await h.prisma.deliveryJob.update({ where: { id: j.id }, data: { status: 'cancelled' } });

      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/cancel`).set(auth(admin)).send({ reason: 'again' }).expect(409);
      await settle();
      expect(fcm.sent).toHaveLength(0);
    });

    it('a failing transport never fails the cancel', async () => {
      fcm.behaviour = () => Promise.reject(new Error('unreachable'));
      const admin = await createActor(h, 'admin');
      const r = await rider();
      await device(r.riderId, 'r');
      const j = await job(r.riderId, 'picked_up');

      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/cancel`).set(auth(admin)).send({ reason: 'Kitchen closed' }).expect(201);
      await waitFor(() => fcm.sent.length === 1, 'the attempted push');
      await settle();

      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: j.id } })).status).toBe('cancelled');
      expect(unhandled).toEqual([]);
    });
  });

  // ===================================================================
  // Lifecycle: deactivation, deletion requests, export
  // ===================================================================

  describe('the account lifecycle', () => {
    it('deactivating a rider deletes their devices — and only theirs', async () => {
      const admin = await createActor(h, 'admin');
      const leaving = await rider({ status: 'approved' });
      const staying = await rider({ status: 'approved' });
      await device(leaving.riderId, 'l1');
      await device(leaving.riderId, 'l2');
      const stays = await device(staying.riderId, 's1');

      await h.api().post(`${API_PREFIX}/admin/riders/${leaving.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Ended by mutual agreement' }).expect(201);

      expect(await devicesOf(leaving.riderId)).toEqual([]);
      expect(await devicesOf(staying.riderId)).toEqual([stays]);
    });

    it('a deactivation that is refused (the rider is mid-delivery) rolls back and leaves the devices where they were', async () => {
      const admin = await createActor(h, 'admin');
      const busy = await rider({ status: 'approved' });
      const token = await device(busy.riderId, 'busy');
      await job(busy.riderId, 'picked_up');

      await h.api().post(`${API_PREFIX}/admin/riders/${busy.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Ended' }).expect(409);

      expect(await devicesOf(busy.riderId)).toEqual([token]);
    });

    it('a deletion REQUEST keeps the devices — and so does taking it back (cancelling must not silently stop the notifications)', async () => {
      const r = await rider({ status: 'approved' });
      const t1 = await device(r.riderId, 'req1');
      const t2 = await device(r.riderId, 'req2');

      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(r.actor)).send({}).expect(200);
      expect(await devicesOf(r.riderId)).toEqual([t1, t2].sort());

      await h.api().post(`${API_PREFIX}/rider/me/deletion-request/cancel`).set(auth(r.actor)).send({}).expect(200);
      expect(await devicesOf(r.riderId)).toEqual([t1, t2].sort());
    });

    it('the data export lists the devices — platform, app version, when registered, when last seen — and no token anywhere in the file', async () => {
      const r = await rider({ status: 'approved' });
      const t1 = tokenFor('export1');
      const t2 = tokenFor('export2');
      await register(r.actor, t1, { appVersion: '1.4.2' }).expect(200);
      await register(r.actor, t2).expect(200);

      const res = await h.api().get(`${API_PREFIX}/rider/me/export`).set(auth(r.actor)).expect(200);

      expect(res.body.devices).toHaveLength(2);
      for (const entry of res.body.devices) {
        expect(Object.keys(entry)).toEqual(['platform', 'appVersion', 'registeredAt', 'lastSeenAt']);
        expect(entry.platform).toBe('android');
        expect(new Date(entry.registeredAt).toISOString()).toBe(entry.registeredAt);
      }
      expect(res.body.devices[0].appVersion).toBe('1.4.2');
      expect(res.body.devices[1].appVersion).toBeNull();
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(t1);
      expect(text).not.toContain(t2);
      expect(text).not.toContain('TKN-');
      expect(res.body.notIncluded.join(' ')).toMatch(/notification tokens/);
    });

    it('a rider with no device gets an empty devices list, and never sees another rider’s', async () => {
      const mine = await rider({ status: 'approved' });
      const theirs = await rider({ status: 'approved' });
      await device(theirs.riderId, 'not-mine');

      const res = await h.api().get(`${API_PREFIX}/rider/me/export`).set(auth(mine.actor)).expect(200);
      expect(res.body.devices).toEqual([]);
    });

    it('no token reaches an audit row, an inbox notification or the rider’s own profile — through registering, assigning, cancelling and deactivating', async () => {
      const admin = await createActor(h, 'admin');
      const r = await rider({ status: 'approved' });
      const token = tokenFor('leaky');
      await register(r.actor, token).expect(200);
      const j = await job(null, 'unassigned');
      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/reassign`).set(auth(admin)).send({ riderId: r.riderId }).expect(201);
      await waitFor(() => fcm.sent.length === 1, 'the assignment push');
      await h.api().post(`${API_PREFIX}/admin/deliveries/${j.id}/cancel`).set(auth(admin)).send({ reason: 'Buyer changed their mind' }).expect(201);
      await waitFor(() => fcm.sent.length === 2, 'the cancellation push');
      await h.api().post(`${API_PREFIX}/admin/riders/${r.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Done' }).expect(201);

      const audit = JSON.stringify(await h.prisma.adminAuditLog.findMany());
      const inbox = JSON.stringify(await h.prisma.notification.findMany());
      expect(audit).toContain('delivery.reassign'); // the capture is not vacuous
      expect(audit).not.toContain('TKN-');
      expect(inbox).not.toContain('TKN-');
      const profile = await h.api().get(`${API_PREFIX}/rider/me`).set(auth(r.actor));
      expect(JSON.stringify(profile.body)).not.toContain('TKN-');
      const detail = await h.api().get(`${API_PREFIX}/admin/riders/${r.riderId}`).set(auth(admin)).expect(200);
      expect(JSON.stringify(detail.body)).not.toContain('TKN-');
    });
  });

});

/**
 * The REAL `FcmClient` under the real module graph — the seam the suite above replaces. This
 * is the state a dev box, CI and a production box with no Firebase account are in, so it is
 * proved as well: the graph builds, an offer is still written and still reaches the rider's
 * poll, and the push is a logged stub — never a throw that stops the dispatcher.
 */
describe('rider push (R6a) — the real FcmClient, no service account', () => {
  let h: Harness;
  let dispatch: DispatchService;
  let saved: string | undefined;
  const lines: string[] = [];

  beforeAll(async () => {
    saved = process.env.FCM_SERVICE_ACCOUNT_FILE;
    process.env.FCM_SERVICE_ACCOUNT_FILE = ''; // whatever a developer's own .env says
    h = await createHarness();
    dispatch = h.app.get(DispatchService);
  });

  afterAll(async () => {
    if (saved === undefined) delete process.env.FCM_SERVICE_ACCOUNT_FILE;
    else process.env.FCM_SERVICE_ACCOUNT_FILE = saved;
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    lines.length = 0;
    jest.spyOn(Logger.prototype, 'warn').mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(' '));
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is bound in the module graph as the real class, and answers not_configured', async () => {
    const client = h.app.get(FcmClient);
    expect(client).toBeInstanceOf(FcmClient);
    expect(await client.send({ token: tokenFor('probe'), notification: { title: 't', body: 'b' }, data: { type: 'offer' }, android: { priority: 'HIGH', ttl: '1s', notification: { channel_id: 'offers', tag: 'x' } } })).toEqual({
      ok: false,
      reason: 'not_configured',
    });
  });

  it('an offer is still written, the tick reports it, and each device costs exactly one [PUSH STUB …] line — with only the last six characters of its token', async () => {
    const consumer = await createActor(h, 'consumer');
    await h.api().post(`${API_PREFIX}/rider-enrolment`).set(auth(consumer)).send({}).expect(200);
    const row = await h.prisma.rider.findUniqueOrThrow({ where: { userId: consumer.userId } });
    await h.prisma.rider.update({
      where: { id: row.id },
      data: { status: 'approved', approvedAt: new Date(), vehicleType: 'bicycle', isOnline: true, onlineSince: new Date(), lastLat: PICKUP.lat, lastLng: PICKUP.lng, lastLocationAt: new Date() },
    });
    const t1 = tokenFor('stub-one');
    const t2 = tokenFor('stub-two');
    await h.prisma.riderDevice.createMany({ data: [t1, t2].map((token) => ({ riderId: row.id, token, platform: 'android' })) });
    const { vendor } = await createKitchen(h, { lat: PICKUP.lat, lng: PICKUP.lng });
    const category = await createCategory(h);
    const buyer = await createActor(h, 'consumer');
    const address = await h.prisma.address.create({
      data: { userId: buyer.userId, label: 'Home', recipientName: 'B', phone: '9111222333', line1: 'L1', city: 'Chandigarh', state: 'Chandigarh', pincode: '160035', lat: DROP.lat, lng: DROP.lng },
    });
    const product = await createProduct(h, vendor.id, category.id, { price: 500 });
    const order = await h.prisma.order.create({
      data: {
        orderNumber: `HK-S-${uniq()}`,
        userId: buyer.userId,
        status: 'placed',
        subtotal: 500,
        total: 500,
        paymentMethod: 'wallet',
        shippingAddressIds: [address.id],
        items: { create: [{ productId: product.id, name: product.name, quantity: 1, price: 500, addressId: address.id, sku: `sku-${uniq()}` }] },
      },
    });
    await h.prisma.deliveryJob.create({
      data: { jobNumber: `HKD-260926-${uniq().toUpperCase().slice(-5)}`, orderId: order.id, vendorId: vendor.id, addressId: address.id, status: 'unassigned', pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, dropLat: DROP.lat, dropLng: DROP.lng, distanceKm: 2.4, deliveryOtp: '4821', basePay: 25, totalPay: 25 },
    });

    const result = await dispatch.tick(new Date());

    expect(result.offered).toBe(1);
    expect(await h.prisma.deliveryOffer.count({ where: { riderId: row.id, status: 'offered' } })).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 300)); // the push is fire-and-forget
    const stub = lines.filter((line) => line.includes('[PUSH STUB'));
    expect(stub).toHaveLength(2);
    expect(stub.every((line) => line.includes('type=offer') && line.includes('title="New delivery offer"'))).toBe(true);
    for (const line of stub) {
      expect(line).not.toContain('TKN-stub');
    }
    expect(stub.some((line) => line.includes(`to=…${t1.slice(-6)}`))).toBe(true);
    expect(stub.some((line) => line.includes(`to=…${t2.slice(-6)}`))).toBe(true);
    // Nothing was forgotten because nothing was sent.
    expect(await h.prisma.riderDevice.count({ where: { riderId: row.id } })).toBe(2);
  });
});

/**
 * A service-account file that is set and broken is one loud ERROR at boot and the same stub —
 * it must never stop the API from starting or the dispatcher from running (CLAUDE.md's provider
 * rule: a missing key is a supported state; a broken one is noticed, not fatal).
 */
describe('rider push (R6a) — a broken FCM_SERVICE_ACCOUNT_FILE', () => {
  let h: Harness;
  let saved: string | undefined;
  let dir: string;
  const errors: string[] = [];

  beforeAll(async () => {
    saved = process.env.FCM_SERVICE_ACCOUNT_FILE;
    dir = mkdtempSync(join(tmpdir(), 'hk-fcm-broken-'));
    const file = join(dir, 'not-a-key.json');
    writeFileSync(file, '-----BEGIN PRIVATE KEY----- this is not json');
    process.env.FCM_SERVICE_ACCOUNT_FILE = file;
    jest.spyOn(Logger.prototype, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });
    h = await createHarness(); // boots the whole app — `FcmClient.onModuleInit` runs and finds the file broken
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    if (saved === undefined) delete process.env.FCM_SERVICE_ACCOUNT_FILE;
    else process.env.FCM_SERVICE_ACCOUNT_FILE = saved;
    await h.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('boots anyway, says so once and loudly, and behaves as the stub', async () => {
    const broken = errors.filter((line) => line.includes('FCM_SERVICE_ACCOUNT_FILE'));
    expect(broken).toHaveLength(1);
    expect(broken[0]).toMatch(/is not valid JSON/);
    expect(broken[0]).toMatch(/push notifications are OFF/);
    expect(broken[0]).not.toContain('this is not json');

    const client = h.app.get(FcmClient);
    expect(await client.send({ token: tokenFor('broken'), notification: { title: 't', body: 'b' }, data: { type: 'offer' }, android: { priority: 'HIGH', ttl: '1s', notification: { channel_id: 'offers', tag: 'x' } } })).toEqual({
      ok: false,
      reason: 'not_configured',
    });
    // ...and the rest of the API is up: a signed-out probe gets the ordinary 401, not a dead server.
    await h.api().put(`${API_PREFIX}/rider/me/device`).send({}).expect(401);
  });
});
