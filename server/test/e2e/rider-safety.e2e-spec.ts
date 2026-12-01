import sharp from 'sharp';
import { AdminScope, RiderStatus } from '@prisma/client';
import { EmailProviderService } from '../../src/notifications/providers/email.provider';
import { SmsProviderService } from '../../src/notifications/providers/sms.provider';
import { WhatsAppService } from '../../src/whatsapp/whatsapp.service';
import { DispatchService } from '../../src/rider/dispatch.service';
import { RiderDutyService } from '../../src/rider/rider-duty.service';
import { RIDER_AGREEMENT_VERSION, RIDER_PRIVACY_VERSION } from '../../src/rider/legal-versions';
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

/** `CLIENT_ORIGIN`'s first entry, which `siteUrl` falls back to under `env.ts`. */
const SITE = 'http://localhost:3000';

const PICKUP = { lat: 30.7196, lng: 76.7601 };
const DROP = { lat: 30.7266, lng: 76.7554 };

let seq = 0;
const uniq = () => `${Date.now().toString(36)}${(seq += 1)}`;

/**
 * R4 (docs/RIDER-APP.md §10) — safety, support and compliance, against a
 * real Postgres. Every rule below is named for what it protects; nothing
 * mocks Prisma. The providers *are* spied on (never the database): an e2e
 * run must not reach a real inbox or phone, and the spy is how "the second
 * press sent no second message" is observable at all.
 *
 * The SOS throttle is per rider and defaults to 5 a minute; every test
 * here uses a fresh rider, so none of them shares a bucket except the one
 * that is *about* the throttle.
 */
describe('rider safety, support and compliance (R4)', () => {
  let h: Harness;
  let dispatch: DispatchService;
  let emailSpy: jest.SpyInstance;
  let smsSpy: jest.SpyInstance;
  let whatsappSpy: jest.SpyInstance;

  beforeAll(async () => {
    h = await createHarness();
    dispatch = h.app.get(DispatchService);
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    emailSpy = jest.spyOn(h.app.get(EmailProviderService), 'sendTemplate').mockResolvedValue({ mock: true });
    smsSpy = jest.spyOn(h.app.get(SmsProviderService), 'send').mockResolvedValue({ mock: true });
    whatsappSpy = jest.spyOn(h.app.get(WhatsAppService), 'sendSosAlert').mockResolvedValue({ mock: true } as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // -------------------------------------------------------------------
  // Fixtures
  // -------------------------------------------------------------------

  async function tinyJpeg(): Promise<Buffer> {
    return sharp({ create: { width: 20, height: 20, channels: 3, background: '#8a6a16' } }).jpeg().toBuffer();
  }

  async function waitFor(condition: () => boolean | Promise<boolean>, what: string, ms = 4000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < ms) {
      if (await condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`Timed out waiting for ${what}`);
  }

  /** A shopper enrolled as a rider through the real route — status `applied`, the state an applicant is in. */
  async function enrolRider() {
    const consumer = await createActor(h, 'consumer');
    const enrol = await h.api().post(`${API_PREFIX}/rider-enrolment`).set(auth(consumer)).send({}).expect(200);
    const rider = await h.prisma.rider.findUniqueOrThrow({ where: { userId: consumer.userId } });
    return {
      actor: actorFromToken(enrol.body.accessToken as string),
      userId: consumer.userId,
      riderId: rider.id,
      refreshToken: enrol.body.refreshToken as string,
    };
  }

  /** An enrolled rider set to a status (and the compliance dates) directly — the fixtures are not the subject. */
  async function riderFixture(
    opts: {
      status?: RiderStatus;
      fullName?: string;
      approvedAt?: Date | null;
      exitedAt?: Date | null;
      online?: boolean;
      phone?: string;
      emergencyPhone?: string;
      govRegisteredAt?: Date | null;
    } = {},
  ) {
    const rider = await enrolRider();
    await h.prisma.rider.update({
      where: { id: rider.riderId },
      data: {
        status: opts.status ?? 'approved',
        fullName: opts.fullName ?? 'Test Rider',
        approvedAt: opts.approvedAt === undefined ? new Date() : opts.approvedAt,
        exitedAt: opts.exitedAt ?? null,
        govRegisteredAt: opts.govRegisteredAt ?? null,
        isOnline: opts.online ?? false,
        aadhaarLast4: '1234',
        vehicleType: 'bicycle',
        dateOfBirth: new Date('2000-01-01'),
        gender: 'female',
        emergencyPhone: opts.emergencyPhone,
      },
    });
    if (opts.phone) await h.prisma.user.update({ where: { id: rider.userId }, data: { phone: opts.phone } });
    return rider;
  }

  /** An admin holding exactly `scopes`. Scopes are read from the database on every request, so setting them after sign-in is honoured. */
  async function adminWith(scopes: AdminScope[], contact: { phone?: string } = {}): Promise<Actor> {
    const admin = await createActor(h, 'admin');
    await h.prisma.user.update({ where: { id: admin.userId }, data: { adminScopes: scopes, ...contact } });
    return admin;
  }

  /** A buyer, a kitchen with a private home pickup address, an order, and a job with real PII on it. */
  async function jobFixture(riderId: string | null, status: 'unassigned' | 'offered' | 'accepted' | 'picked_up' | 'delivered', overrides: { jobNumber?: string; deliveryOtp?: string } = {}) {
    const { vendor } = await createKitchen(h, { lat: PICKUP.lat, lng: PICKUP.lng });
    await h.prisma.vendorProfile.create({
      data: {
        vendorId: vendor.id,
        pickupAddressLine1: 'KITCHEN-HOME-SECRET Sector 34',
        pickupPincode: '160034',
        pickupPhone: '9000000001',
      },
    });
    const category = await createCategory(h);
    const buyer = await createActor(h, 'consumer');
    const address = await h.prisma.address.create({
      data: {
        userId: buyer.userId,
        label: 'Home',
        recipientName: 'BUYER-NAME-SECRET',
        phone: '9111222333',
        line1: 'BUYER-DOOR-SECRET 42',
        instructions: 'Ring the bell twice',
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
        paymentMethod: 'cod',
        shippingAddressIds: [address.id],
        items: {
          create: [{ productId: product.id, name: product.name, quantity: 1, price: 500, addressId: address.id, sku: `sku-${uniq()}` }],
        },
      },
    });
    const job = await h.prisma.deliveryJob.create({
      data: {
        jobNumber: overrides.jobNumber ?? `HK-J-${uniq()}`,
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
        deliveryOtp: overrides.deliveryOtp ?? '4821',
        basePay: 25,
        totalPay: 25,
        ...(status === 'delivered' ? { deliveredAt: new Date() } : {}),
      },
    });
    return { job, order, buyer, vendor };
  }

  /** The SOS emails only — sign-up sends a welcome email through the same provider, and the spy sees both. */
  const sosEmails = () => emailSpy.mock.calls.filter((call) => String(call[1]).startsWith('SOS from rider'));

  async function adminInboxFor(userId: string, refType: string) {
    return h.prisma.notification.findMany({ where: { userId, refType }, orderBy: { createdAt: 'asc' } });
  }

  // ===================================================================
  // R-1 GET /rider/legal, and consent versions
  // ===================================================================

  describe('GET /rider/legal and the consent versions', () => {
    it('answers the current versions, the two document URLs, and the two numbers — with 112 as the emergency default and no support phone until one is set', async () => {
      const rider = await enrolRider(); // status `applied`: the consent screen is the first thing an applicant meets

      const res = await h.api().get(`${API_PREFIX}/rider/legal`).set(auth(rider.actor)).expect(200);

      expect(res.body).toEqual({
        agreementVersion: '2026-09-26.1',
        privacyVersion: '2026-09-26.1',
        effectiveDate: '2026-09-26',
        agreementUrl: `${SITE}/rider/terms`,
        privacyUrl: `${SITE}/rider/privacy`,
        supportPhone: null,
        emergencyPhone: '112',
      });
    });

    it('reads the support and emergency numbers from PlatformSettings, and treats a blank value as unset', async () => {
      const rider = await enrolRider();
      await h.prisma.platformSetting.create({ data: { key: 'rider.supportPhone', value: '+911800123456' } });
      await h.prisma.platformSetting.create({ data: { key: 'rider.emergencyPhone', value: '100' } });

      const set = await h.api().get(`${API_PREFIX}/rider/legal`).set(auth(rider.actor)).expect(200);
      expect(set.body.supportPhone).toBe('+911800123456');
      expect(set.body.emergencyPhone).toBe('100');

      await h.prisma.platformSetting.update({ where: { key: 'rider.supportPhone' }, data: { value: '   ' } });
      await h.prisma.platformSetting.update({ where: { key: 'rider.emergencyPhone' }, data: { value: '' } });
      const blank = await h.api().get(`${API_PREFIX}/rider/legal`).set(auth(rider.actor)).expect(200);
      expect(blank.body.supportPhone).toBeNull();
      expect(blank.body.emergencyPhone).toBe('112');
    });

    it('is a rider route — a shopper is refused', async () => {
      const shopper = await createActor(h, 'consumer');
      await h.api().get(`${API_PREFIX}/rider/legal`).set(auth(shopper)).expect(403);
    });

    it('records an acceptance of the current versions', async () => {
      const rider = await enrolRider();

      const res = await h
        .api()
        .post(`${API_PREFIX}/rider/me/consents`)
        .set(auth(rider.actor))
        .send({ agreementVersion: RIDER_AGREEMENT_VERSION, privacyVersion: RIDER_PRIVACY_VERSION })
        .expect(201);

      expect(res.body.consents.agreementVersion).toBe('2026-09-26.1');
      expect(res.body.consents.privacyVersion).toBe('2026-09-26.1');
      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.agreementVersion).toBe('2026-09-26.1');
      expect(row.agreementAcceptedAt).not.toBeNull();
    });

    it('refuses a stale version with a sentence that says what to do, and records nothing', async () => {
      const rider = await enrolRider();

      const res = await h
        .api()
        .post(`${API_PREFIX}/rider/me/consents`)
        .set(auth(rider.actor))
        .send({ agreementVersion: 'draft-2026-09-14', privacyVersion: RIDER_PRIVACY_VERSION })
        .expect(400);

      expect(errorOf(res).message).toMatch(/Rider Agreement/);
      expect(errorOf(res).message).toMatch(/reopen/i);
      expect(errorOf(res).message).toMatch(/out of date/i);

      // Atomic: the valid privacy half must not have been saved either.
      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.agreementVersion).toBeNull();
      expect(row.privacyVersion).toBeNull();
      expect(row.privacyAcceptedAt).toBeNull();
    });

    it('keeps an older accepted version as recorded — there is no re-consent flow — and only holds a new acceptance to the current one', async () => {
      const rider = await enrolRider();
      const earlier = new Date('2026-09-14T10:00:00.000Z');
      await h.prisma.rider.update({
        where: { id: rider.riderId },
        data: { agreementVersion: 'draft-2026-09-14', agreementAcceptedAt: earlier },
      });

      // Sending only a different consent leaves the draft acceptance alone.
      await h.api().post(`${API_PREFIX}/rider/me/consents`).set(auth(rider.actor)).send({ location: true }).expect(201);

      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.agreementVersion).toBe('draft-2026-09-14');
      expect(row.agreementAcceptedAt?.toISOString()).toBe(earlier.toISOString());
      expect(row.locationConsentAt).not.toBeNull();
    });
  });

  // ===================================================================
  // R-2 POST /rider/sos
  // ===================================================================

  describe('POST /rider/sos', () => {
    it('stores the position the rider sent, answers 201 with the numbers to dial, and falls back to 112 when the rider gave no emergency contact', async () => {
      const rider = await riderFixture({ online: true });

      const res = await h
        .api()
        .post(`${API_PREFIX}/rider/sos`)
        .set(auth(rider.actor))
        .send({ lat: 30.7196, lng: 76.7601 })
        .expect(201);

      expect(res.body).toEqual({
        id: expect.any(String),
        status: 'open',
        createdAt: expect.any(String),
        emergencyContactPhone: '112',
        supportPhone: null,
        duplicate: false,
      });
      const row = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row).toMatchObject({ riderId: rider.riderId, status: 'open', lat: 30.7196, lng: 76.7601, jobId: null });
    });

    it('dials the rider’s own emergency contact when they gave one, and shows the support phone once it is set', async () => {
      const rider = await riderFixture({ emergencyPhone: '+919988776655' });
      await h.prisma.platformSetting.create({ data: { key: 'rider.supportPhone', value: '+911800123456' } });

      const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);

      expect(res.body.emergencyContactPhone).toBe('+919988776655');
      expect(res.body.supportPhone).toBe('+911800123456');
    });

    it('is never refused for a rider who is not approved — an applicant, a rejected rider and a deactivated one can all raise it', async () => {
      for (const status of ['applied', 'rejected', 'suspended', 'deactivated'] as const) {
        const rider = await riderFixture({ status });
        const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);
        expect(res.body.status).toBe('open');
      }
    });

    it('stores no position — null, never 0,0 — when the rider sent none and has no recent ping', async () => {
      const rider = await riderFixture();

      const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);

      const row = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row.lat).toBeNull();
      expect(row.lng).toBeNull();
    });

    it('falls back to the newest location ping from the last fifteen minutes, and ignores an older one', async () => {
      const rider = await riderFixture();
      const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000);
      await h.prisma.riderLocationPing.createMany({
        data: [
          { riderId: rider.riderId, lat: 30.1, lng: 76.1, recordedAt: minutesAgo(20) }, // too old
          { riderId: rider.riderId, lat: 30.2, lng: 76.2, recordedAt: minutesAgo(10) }, // newest fresh
          { riderId: rider.riderId, lat: 30.3, lng: 76.3, recordedAt: minutesAgo(14) }, // fresh but older than the one above
        ],
      });

      const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);

      const row = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: res.body.id } });
      expect([row.lat, row.lng]).toEqual([30.2, 76.2]);
    });

    it('does not use a ping that is more than fifteen minutes old', async () => {
      const rider = await riderFixture();
      await h.prisma.riderLocationPing.create({
        data: { riderId: rider.riderId, lat: 30.1, lng: 76.1, recordedAt: new Date(Date.now() - 16 * 60_000) },
      });

      const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);

      const row = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row.lat).toBeNull();
    });

    it('drops an unusable position instead of refusing the alert — 0,0, out of range, and half a pair', async () => {
      const rider = await riderFixture();

      for (const body of [{ lat: 0, lng: 0 }, { lat: 500, lng: 76.7 }, { lat: 30.7 }, { lat: 'abc', lng: 'def' }]) {
        // A duplicate inside the window would hide the row; open a fresh one each time.
        await h.prisma.riderSosEvent.updateMany({ where: { riderId: rider.riderId }, data: { status: 'resolved' } });
        const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send(body).expect(201);
        const row = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: res.body.id } });
        expect([row.lat, row.lng]).toEqual([null, null]);
      }
    });

    it('drops a job id that is not the rider’s — never a refusal — and links one that is', async () => {
      const rider = await riderFixture();
      const other = await riderFixture({ fullName: 'Somebody Else' });
      const others = await jobFixture(other.riderId, 'accepted');
      const mine = await jobFixture(rider.riderId, 'accepted');

      const foreign = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ jobId: others.job.id }).expect(201);
      expect((await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: foreign.body.id } })).jobId).toBeNull();

      const bogus = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(other.actor)).send({ jobId: 'no-such-job' }).expect(201);
      expect((await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: bogus.body.id } })).jobId).toBeNull();

      await h.prisma.riderSosEvent.updateMany({ where: { riderId: rider.riderId }, data: { status: 'resolved' } });
      const own = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ jobId: mine.job.id }).expect(201);
      expect((await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: own.body.id } })).jobId).toBe(mine.job.id);
    });

    it('a second press inside ten minutes is the same alert: 201 with duplicate true, one row, and no second message on any channel', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma', phone: '+919876500001' });
      const admin = await adminWith(['riders'], { phone: '+919876500099' });
      // The admin has switched every channel off. Preferences must not apply.
      await h.prisma.notificationPreference.createMany({
        data: (['account', 'order'] as const).map((category) => ({
          userId: admin.userId,
          category,
          sms: false,
          whatsapp: false,
          email: false,
          inapp: false,
        })),
      });

      const first = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7, lng: 76.7 }).expect(201);
      expect(first.body.duplicate).toBe(false);
      await waitFor(() => sosEmails().length >= 1 && smsSpy.mock.calls.length >= 1 && whatsappSpy.mock.calls.length >= 1, 'the first alert on every channel');

      const second = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7, lng: 76.7 }).expect(201);
      expect(second.body.duplicate).toBe(true);
      expect(second.body.id).toBe(first.body.id);
      expect(second.body.status).toBe('open');

      // Give a wrongly-fired second send time to show up before asserting its absence.
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(await h.prisma.riderSosEvent.count({ where: { riderId: rider.riderId } })).toBe(1);
      expect(await adminInboxFor(admin.userId, 'riderSos')).toHaveLength(1);
      expect(sosEmails()).toHaveLength(1);
      expect(smsSpy).toHaveBeenCalledTimes(1);
      expect(whatsappSpy).toHaveBeenCalledTimes(1);
    });

    it('refreshes the open alert’s position when the repeat press carries one — better than none, and newer than the last', async () => {
      const rider = await riderFixture();

      const first = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);
      expect((await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: first.body.id } })).lat).toBeNull();

      const second = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.71, lng: 76.71 }).expect(201);
      expect(second.body).toMatchObject({ id: first.body.id, duplicate: true });
      const afterSecond = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: first.body.id } });
      expect([afterSecond.lat, afterSecond.lng]).toEqual([30.71, 76.71]);

      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.72, lng: 76.72 }).expect(201);
      const afterThird = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: first.body.id } });
      expect([afterThird.lat, afterThird.lng]).toEqual([30.72, 76.72]);
    });

    it('a repeat press with no position never blanks the position the alert already has', async () => {
      const rider = await riderFixture();
      const first = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.71, lng: 76.71 }).expect(201);

      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);

      const row = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: first.body.id } });
      expect([row.lat, row.lng]).toEqual([30.71, 76.71]);
    });

    it('a press three minutes after the first is still the same alert — a rider pressing every couple of minutes pages the admins once, not every time', async () => {
      const rider = await riderFixture();
      const admin = await adminWith(['riders'], { phone: '+919876500099' });

      const first = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7, lng: 76.7 }).expect(201);
      await waitFor(() => smsSpy.mock.calls.length >= 1, 'the first alert');

      // Three minutes on, then six: each still inside the ten-minute window of the same open alert.
      for (const minutesAgo of [3, 6]) {
        await h.prisma.riderSosEvent.update({ where: { id: first.body.id }, data: { createdAt: new Date(Date.now() - minutesAgo * 60_000) } });
        const repeat = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.71, lng: 76.71 }).expect(201);
        expect(repeat.body).toMatchObject({ id: first.body.id, duplicate: true });
      }

      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(await h.prisma.riderSosEvent.count({ where: { riderId: rider.riderId } })).toBe(1);
      expect(await adminInboxFor(admin.userId, 'riderSos')).toHaveLength(1);
      expect(smsSpy).toHaveBeenCalledTimes(1);
      const row = await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: first.body.id } });
      expect([row.lat, row.lng]).toEqual([30.71, 76.71]); // the position still follows the rider
    });

    it('an alert older than ten minutes, or one already acknowledged, does not absorb a new press — it is a new emergency and tells the admin again', async () => {
      const rider = await riderFixture();
      const admin = await adminWith(['riders']);

      const first = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);
      await h.prisma.riderSosEvent.update({ where: { id: first.body.id }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } });

      const later = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);
      expect(later.body.duplicate).toBe(false);
      expect(later.body.id).not.toBe(first.body.id);

      await h.prisma.riderSosEvent.update({ where: { id: later.body.id }, data: { status: 'acknowledged' } });
      const afterAck = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);
      expect(afterAck.body.duplicate).toBe(false);

      expect(await h.prisma.riderSosEvent.count({ where: { riderId: rider.riderId } })).toBe(3);
      expect(await adminInboxFor(admin.userId, 'riderSos')).toHaveLength(3);
    });

    it('several presses landing at the same instant still make one alert', async () => {
      const rider = await riderFixture();
      await adminWith(['riders']);

      // Four, not two: the budget is five a minute, and more contenders
      // make the interleaving that needs the row lock likelier. This
      // asserts the outcome; on a fast local database the requests may
      // still serialise, in which case the lock in `RiderSosService` is
      // what guarantees the same outcome under a real interleaving.
      const results = await Promise.all(
        [1, 2, 3, 4].map(() => h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7, lng: 76.7 })),
      );

      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
      expect(results.filter((r) => r.body.duplicate === false)).toHaveLength(1);
      expect(await h.prisma.riderSosEvent.count({ where: { riderId: rider.riderId } })).toBe(1);
    });

    it('alerts every admin who holds the riders scope, in the inbox, and nobody else', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma' });
      const ridersAdmin = await adminWith(['riders']);
      const fullAdmin = await createActor(h, 'admin'); // every section, riders included
      const catalogAdmin = await adminWith(['catalog']);
      const suspendedAdmin = await adminWith(['riders']);
      await h.prisma.user.update({ where: { id: suspendedAdmin.userId }, data: { suspended: true } });

      const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7196, lng: 76.7601 }).expect(201);

      for (const admin of [ridersAdmin, fullAdmin]) {
        const [alert, ...rest] = await adminInboxFor(admin.userId, 'riderSos');
        expect(rest).toHaveLength(0);
        expect(alert).toMatchObject({ channel: 'inapp', refId: res.body.id, read: false });
        expect(alert.title).toBe('SOS from rider Asha Verma');
        expect(alert.body).toContain('https://www.google.com/maps?q=30.719600,76.760100');
        expect(alert.body).toContain(`${SITE}/admin/sos`);
      }
      expect(await adminInboxFor(catalogAdmin.userId, 'riderSos')).toHaveLength(0);
      expect(await adminInboxFor(suspendedAdmin.userId, 'riderSos')).toHaveLength(0);
    });

    it('says so in the alert when there was no position, and never prints 0,0', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma' });
      const admin = await adminWith(['riders']);

      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);

      const [alert] = await adminInboxFor(admin.userId, 'riderSos');
      expect(alert.body).toContain('No location was available');
      expect(alert.body).not.toMatch(/maps\?q=/);
    });

    it('sends on email, SMS and WhatsApp to an admin who has the contact details — HTML through the shared shell — and skips a channel with no address', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma' });
      const admin = await adminWith(['riders'], { phone: '+919876500099' });

      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7196, lng: 76.7601 }).expect(201);
      await waitFor(() => sosEmails().length >= 1 && smsSpy.mock.calls.length >= 1 && whatsappSpy.mock.calls.length >= 1, 'all three channels');

      const adminRow = await h.prisma.user.findUniqueOrThrow({ where: { id: admin.userId } });
      // `sendTemplate` renders HTML + text from one input (email-template.ts).
      const [email] = sosEmails();
      expect(email[0]).toBe(adminRow.email);
      expect(email[1]).toBe('SOS from rider Asha Verma');
      expect(email[2]).toMatchObject({ heading: 'SOS from rider Asha Verma', button: { url: `${SITE}/admin/sos` } });
      expect(smsSpy.mock.calls[0][0]).toBe('+919876500099');
      expect(smsSpy.mock.calls[0][1]).toContain('Asha Verma pressed SOS');
      expect(whatsappSpy.mock.calls[0][0]).toBe('+919876500099');
    });

    it('puts a rider’s own free text through as one plain line — a name with a line break and a link cannot pose as a message from the platform on SMS, WhatsApp or the inbox', async () => {
      const rider = await riderFixture({ fullName: 'Asha\nCall 100 now. Open http://evil.example/login', phone: '+919876500001' });
      const admin = await adminWith(['riders'], { phone: '+919876500099' });

      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7196, lng: 76.7601 }).expect(201);
      await waitFor(() => smsSpy.mock.calls.length >= 1 && whatsappSpy.mock.calls.length >= 1, 'the SMS and WhatsApp alerts');

      const [inbox] = await adminInboxFor(admin.userId, 'riderSos');
      const everywhere = [String(smsSpy.mock.calls[0][1]), String(whatsappSpy.mock.calls[0][1]), inbox.body, inbox.title];
      for (const text of everywhere) {
        expect(text).not.toContain('evil.example');
        expect(text).not.toMatch(/[\r\n]/);
      }
      // Hand-computed: the newline becomes a space and the link is removed.
      expect(String(smsSpy.mock.calls[0][1])).toContain('Asha Call 100 now. Open pressed SOS');
      expect(inbox.title).toBe('SOS from rider Asha Call 100 now. Open');
    });

    it('a failing provider is logged and never fails the alert — the row is the source of truth, and the other channels still go', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma' });
      await adminWith(['riders'], { phone: '+919876500099' });
      emailSpy.mockRejectedValue(new Error('smtp is down'));
      smsSpy.mockRejectedValue(new Error('twilio is down'));

      const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7, lng: 76.7 }).expect(201);
      expect(res.body.duplicate).toBe(false);

      await waitFor(() => whatsappSpy.mock.calls.length >= 1, 'WhatsApp, which was not the failing channel');
      expect(await h.prisma.riderSosEvent.count({ where: { id: res.body.id } })).toBe(1);
    });

    it('still raises the alert, and answers 201, when no admin holds the riders scope at all', async () => {
      const rider = await riderFixture();
      await adminWith(['catalog']);

      const res = await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);

      expect(await h.prisma.riderSosEvent.count({ where: { id: res.body.id } })).toBe(1);
      expect(sosEmails()).toHaveLength(0);
    });

    it('is a rider route — a shopper and an admin are refused', async () => {
      const shopper = await createActor(h, 'consumer');
      const admin = await createActor(h, 'admin');
      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(shopper)).send({}).expect(403);
      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(admin)).send({}).expect(403);
    });

    it('is throttled to five presses a minute per session, not per IP — the sixth is 429, and a different rider on the same IP is unaffected', async () => {
      const rider = await riderFixture();
      const neighbour = await riderFixture({ fullName: 'Neighbour' });

      for (let i = 0; i < 5; i += 1) {
        await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);
      }
      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(429);

      // Same machine, same IP — a different session has its own budget.
      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(neighbour.actor)).send({}).expect(201);
    });
  });

  // ===================================================================
  // A-1 admin SOS queue
  // ===================================================================

  describe('the admin SOS queue', () => {
    /** Three alerts in three states, created so "open first, then newest" is distinguishable from "newest first". */
    async function threeAlerts() {
      const rider = await riderFixture({ fullName: 'Asha Verma', phone: '+919876500001' });
      await h.prisma.rider.update({ where: { id: rider.riderId }, data: { vehicleType: 'scooter' } });
      const zone = await h.prisma.deliveryZone.create({ data: { name: 'Sector 34', city: 'Chandigarh', centerLat: PICKUP.lat, centerLng: PICKUP.lng, radiusKm: 6 } });
      await h.prisma.rider.update({ where: { id: rider.riderId }, data: { homeZoneId: zone.id } });
      const { job, order } = await jobFixture(rider.riderId, 'picked_up');
      const at = (m: number) => new Date(Date.now() - m * 60_000);
      const open = await h.prisma.riderSosEvent.create({ data: { riderId: rider.riderId, jobId: job.id, lat: 30.7, lng: 76.7, status: 'open', createdAt: at(50) } });
      const acknowledged = await h.prisma.riderSosEvent.create({ data: { riderId: rider.riderId, status: 'acknowledged', createdAt: at(30) } });
      const resolved = await h.prisma.riderSosEvent.create({ data: { riderId: rider.riderId, status: 'resolved', note: 'Fine', createdAt: at(10) } });
      return { rider, job, order, open, acknowledged, resolved };
    }

    it('opens on the open filter, with counts for every status that do not move with the filter', async () => {
      const { open } = await threeAlerts();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/sos`).set(auth(admin)).expect(200);

      expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([open.id]);
      expect(res.body).toMatchObject({ total: 1, page: 1, pageSize: 25, summary: { open: 1, acknowledged: 1, resolved: 1 } });

      const resolvedOnly = await h.api().get(`${API_PREFIX}/admin/sos?status=resolved`).set(auth(admin)).expect(200);
      expect(resolvedOnly.body.total).toBe(1);
      expect(resolvedOnly.body.summary).toEqual({ open: 1, acknowledged: 1, resolved: 1 });
    });

    it('orders "all" as open first and then newest — not by enum order, which would put acknowledged second', async () => {
      const { open, acknowledged, resolved } = await threeAlerts();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/sos?status=all`).set(auth(admin)).expect(200);

      // The resolved alert is the newest; the open one is the oldest.
      expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([open.id, resolved.id, acknowledged.id]);
      expect(res.body.total).toBe(3);
    });

    it('pages, and the pages together are the whole ordered list', async () => {
      const { open, acknowledged, resolved } = await threeAlerts();
      const admin = await adminWith(['riders']);

      const pages = [];
      for (const page of [1, 2, 3]) {
        const res = await h.api().get(`${API_PREFIX}/admin/sos?status=all&pageSize=1&page=${page}`).set(auth(admin)).expect(200);
        pages.push(...res.body.items.map((i: { id: string }) => i.id));
        expect(res.body.total).toBe(3);
      }
      expect(pages).toEqual([open.id, resolved.id, acknowledged.id]);
    });

    it('shows who, where and on which delivery — the rider’s phone, zone and vehicle, the job’s order reference, and null for what is unknown', async () => {
      const { open, acknowledged, order, job, rider } = await threeAlerts();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/sos?status=all`).set(auth(admin)).expect(200);
      const withJob = res.body.items.find((i: { id: string }) => i.id === open.id);
      const withoutJob = res.body.items.find((i: { id: string }) => i.id === acknowledged.id);

      expect(withJob).toEqual({
        id: open.id,
        status: 'open',
        createdAt: expect.any(String),
        lat: 30.7,
        lng: 76.7,
        note: null,
        acknowledgedAt: null,
        acknowledgedBy: null,
        resolvedAt: null,
        resolvedBy: null,
        rider: { id: rider.riderId, name: 'Asha Verma', phone: '+919876500001', vehicleType: 'scooter', zoneName: 'Sector 34' },
        job: { id: job.id, orderRef: order.orderNumber, status: 'picked_up' },
      });
      expect(withoutJob.job).toBeNull();
      expect(withoutJob.lat).toBeNull();
      expect(withoutJob.lng).toBeNull();
    });

    it('acknowledges an open alert, records who, audits it, and refuses a second acknowledgement with a sentence naming the first admin', async () => {
      const { open } = await threeAlerts();
      const first = await adminWith(['riders']);
      const second = await adminWith(['riders']);
      const firstName = (await h.prisma.user.findUniqueOrThrow({ where: { id: first.userId } })).name;

      const res = await h.api().post(`${API_PREFIX}/admin/sos/${open.id}/acknowledge`).set(auth(first)).expect(201);
      expect(res.body.status).toBe('acknowledged');
      expect(res.body.acknowledgedBy).toEqual({ id: first.userId, name: firstName });
      expect(res.body.acknowledgedAt).toEqual(expect.any(String));
      expect(res.body.resolvedBy).toBeNull();

      const again = await h.api().post(`${API_PREFIX}/admin/sos/${open.id}/acknowledge`).set(auth(second)).expect(409);
      expect(errorOf(again).message).toMatch(/already acknowledged/);
      expect(errorOf(again).message).toContain(firstName);

      const audit = await h.prisma.adminAuditLog.findMany({ where: { action: 'sos.acknowledge', targetId: open.id } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorId: first.userId, targetType: 'RiderSosEvent' });
    });

    it('resolves with a required note, stores it, audits it, and refuses a second resolution', async () => {
      const { acknowledged } = await threeAlerts();
      const admin = await adminWith(['riders']);

      await h.api().post(`${API_PREFIX}/admin/sos/${acknowledged.id}/resolve`).set(auth(admin)).send({}).expect(400);
      await h.api().post(`${API_PREFIX}/admin/sos/${acknowledged.id}/resolve`).set(auth(admin)).send({ note: '    ' }).expect(400);
      await h.api().post(`${API_PREFIX}/admin/sos/${acknowledged.id}/resolve`).set(auth(admin)).send({ note: 'x'.repeat(1001) }).expect(400);

      const res = await h
        .api()
        .post(`${API_PREFIX}/admin/sos/${acknowledged.id}/resolve`)
        .set(auth(admin))
        .send({ note: '  Spoke to the rider — a fall, no injury, back on the road.  ' })
        .expect(201);
      expect(res.body.status).toBe('resolved');
      expect(res.body.note).toBe('Spoke to the rider — a fall, no injury, back on the road.');
      expect(res.body.resolvedBy.id).toBe(admin.userId);
      expect(res.body.resolvedAt).toEqual(expect.any(String));

      const again = await h.api().post(`${API_PREFIX}/admin/sos/${acknowledged.id}/resolve`).set(auth(admin)).send({ note: 'again' }).expect(409);
      expect(errorOf(again).message).toMatch(/already resolved/);

      const audit = await h.prisma.adminAuditLog.findMany({ where: { action: 'sos.resolve', targetId: acknowledged.id } });
      expect(audit).toHaveLength(1);
      expect(audit[0].metadata).toMatchObject({ note: 'Spoke to the rider — a fall, no injury, back on the road.' });
    });

    it('lets an open alert be resolved straight away, and refuses to acknowledge one that is already resolved', async () => {
      const { open, resolved } = await threeAlerts();
      const admin = await adminWith(['riders']);

      const res = await h.api().post(`${API_PREFIX}/admin/sos/${open.id}/resolve`).set(auth(admin)).send({ note: 'False alarm' }).expect(201);
      expect(res.body.status).toBe('resolved');
      expect(res.body.acknowledgedBy).toBeNull();

      const refused = await h.api().post(`${API_PREFIX}/admin/sos/${resolved.id}/acknowledge`).set(auth(admin)).expect(409);
      expect(errorOf(refused).message).toMatch(/already resolved/);
    });

    it('answers 404 for an alert that does not exist', async () => {
      const admin = await adminWith(['riders']);
      await h.api().post(`${API_PREFIX}/admin/sos/nope/acknowledge`).set(auth(admin)).expect(404);
      await h.api().post(`${API_PREFIX}/admin/sos/nope/resolve`).set(auth(admin)).send({ note: 'x' }).expect(404);
    });

    it('lets exactly one of two simultaneous acknowledgements win', async () => {
      const { open } = await threeAlerts();
      const a = await adminWith(['riders']);
      const b = await adminWith(['riders']);

      const results = await Promise.all([
        h.api().post(`${API_PREFIX}/admin/sos/${open.id}/acknowledge`).set(auth(a)),
        h.api().post(`${API_PREFIX}/admin/sos/${open.id}/acknowledge`).set(auth(b)),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await h.prisma.adminAuditLog.count({ where: { action: 'sos.acknowledge', targetId: open.id } })).toBe(1);
    });

    it('a riders-only sub-admin can read the queue and act on an alert, and still cannot verify a deposit or pay out — money stays under finance', async () => {
      const { open, rider } = await threeAlerts();
      const ridersOnly = await adminWith(['riders']);
      const deposit = await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 100, utr: '123456789012' } });

      await h.api().get(`${API_PREFIX}/admin/sos`).set(auth(ridersOnly)).expect(200);
      await h.api().post(`${API_PREFIX}/admin/sos/${open.id}/acknowledge`).set(auth(ridersOnly)).expect(201);

      const verify = await h.api().post(`${API_PREFIX}/admin/rider-deposits/${deposit.id}/verify`).set(auth(ridersOnly)).expect(403);
      expect(errorOf(verify).message).toMatch(/finance/);
      await h.api().get(`${API_PREFIX}/admin/rider-payouts`).set(auth(ridersOnly)).expect(403);
      expect((await h.prisma.riderDeposit.findUniqueOrThrow({ where: { id: deposit.id } })).status).toBe('pending');
    });

    it('refuses an admin without the riders scope, and every non-admin', async () => {
      const { open } = await threeAlerts();
      const catalogOnly = await adminWith(['catalog', 'support']);
      const shopper = await createActor(h, 'consumer');
      const rider = await enrolRider();

      const forbidden = await h.api().get(`${API_PREFIX}/admin/sos`).set(auth(catalogOnly)).expect(403);
      expect(errorOf(forbidden).message).toMatch(/riders/);
      await h.api().post(`${API_PREFIX}/admin/sos/${open.id}/acknowledge`).set(auth(catalogOnly)).expect(403);
      await h.api().post(`${API_PREFIX}/admin/sos/${open.id}/resolve`).set(auth(catalogOnly)).send({ note: 'x' }).expect(403);
      await h.api().get(`${API_PREFIX}/admin/sos`).set(auth(shopper)).expect(403);
      await h.api().get(`${API_PREFIX}/admin/sos`).set(auth(rider.actor)).expect(403);
      await h.api().get(`${API_PREFIX}/admin/sos`).expect(401);

      expect((await h.prisma.riderSosEvent.findUniqueOrThrow({ where: { id: open.id } })).status).toBe('open');
    });

    it('rejects an unknown status filter with a 400 rather than answering an empty queue', async () => {
      const admin = await adminWith(['riders']);
      await h.api().get(`${API_PREFIX}/admin/sos?status=urgent`).set(auth(admin)).expect(400);
    });
  });

  // ===================================================================
  // R-3 support categories
  // ===================================================================

  describe('support tickets from a rider', () => {
    const ticket = { subject: 'Where is my payout', channel: 'chat', message: 'It has been two weeks.' };

    it('accepts a rider’s ticket with a category, returns it on create, list and read, and shows it to the desk', async () => {
      const rider = await riderFixture();

      const created = await h.api().post(`${API_PREFIX}/support/tickets`).set(auth(rider.actor)).send({ ...ticket, category: 'payout' }).expect(201);
      expect(created.body.category).toBe('payout');

      const list = await h.api().get(`${API_PREFIX}/support/tickets`).set(auth(rider.actor)).expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0].category).toBe('payout');
      const one = await h.api().get(`${API_PREFIX}/support/tickets/${created.body.id}`).set(auth(rider.actor)).expect(200);
      expect(one.body.category).toBe('payout');

      const admin = await createActor(h, 'admin');
      const queue = await h.api().get(`${API_PREFIX}/admin/support/tickets`).set(auth(admin)).expect(200);
      expect(queue.body.items[0].category).toBe('payout');
      expect(queue.body.items[0].userName).toBeDefined();
    });

    it('accepts every category on the list and refuses one that is not', async () => {
      const rider = await riderFixture();
      for (const category of ['payout', 'cash_deposit', 'order_problem', 'app_problem', 'safety_accident', 'account_documents', 'other']) {
        const res = await h.api().post(`${API_PREFIX}/support/tickets`).set(auth(rider.actor)).send({ ...ticket, category }).expect(201);
        expect(res.body.category).toBe(category);
      }
      await h.api().post(`${API_PREFIX}/support/tickets`).set(auth(rider.actor)).send({ ...ticket, category: 'refund_me' }).expect(400);
    });

    it('works for an applicant who is not approved yet, with no category, and carries null', async () => {
      const rider = await riderFixture({ status: 'applied', approvedAt: null });
      const res = await h.api().post(`${API_PREFIX}/support/tickets`).set(auth(rider.actor)).send(ticket).expect(201);
      expect(res.body.category).toBeNull();
    });

    it('leaves every other role’s tickets exactly as they were — a category from a shopper is ignored, and their ticket carries null', async () => {
      const shopper = await createActor(h, 'consumer');
      const res = await h.api().post(`${API_PREFIX}/support/tickets`).set(auth(shopper)).send({ ...ticket, category: 'payout' }).expect(201);
      expect(res.body.category).toBeNull();
      expect(res.body.status).toBe('open');
      expect(res.body.messages).toHaveLength(1);
    });

    it('lets a rider write back on their own ticket, and only their own', async () => {
      const rider = await riderFixture();
      const other = await riderFixture({ fullName: 'Somebody Else' });
      const created = await h.api().post(`${API_PREFIX}/support/tickets`).set(auth(rider.actor)).send(ticket).expect(201);

      await h.api().post(`${API_PREFIX}/support/tickets/${created.body.id}/messages`).set(auth(rider.actor)).send({ body: 'Any news?' }).expect(201);
      await h.api().get(`${API_PREFIX}/support/tickets/${created.body.id}`).set(auth(other.actor)).expect(404);
    });
  });

  // ===================================================================
  // R-4 deletion request
  // ===================================================================

  describe('POST /rider/me/deletion-request', () => {
    it('records the request, takes the rider offline, is visible to them and to the admin filter, and tells the admins who hold riders', async () => {
      const rider = await riderFixture({ online: true, fullName: 'Asha Verma' });
      const other = await riderFixture({ fullName: 'Stays' });
      const admin = await adminWith(['riders']);

      const before = await h.api().get(`${API_PREFIX}/rider/me`).set(auth(rider.actor)).expect(200);
      expect(before.body.deletionRequestedAt).toBeNull();
      expect(before.body.exitedAt).toBeNull();

      const res = await h
        .api()
        .post(`${API_PREFIX}/rider/me/deletion-request`)
        .set(auth(rider.actor))
        .send({ reason: 'Moving to another city' })
        .expect(200);
      expect(res.body).toEqual({ requestedAt: expect.any(String), alreadyRequested: false });

      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.deletionRequestedAt?.toISOString()).toBe(res.body.requestedAt);
      expect(row.isOnline).toBe(false);
      expect(row.status).toBe('approved'); // nothing is deleted or deactivated by asking

      const after = await h.api().get(`${API_PREFIX}/rider/me`).set(auth(rider.actor)).expect(200);
      expect(after.body.deletionRequestedAt).toBe(res.body.requestedAt);

      const filtered = await h.api().get(`${API_PREFIX}/admin/riders?deletionRequested=true`).set(auth(admin)).expect(200);
      expect(filtered.body.items.map((r: { id: string }) => r.id)).toEqual([rider.riderId]);
      expect(filtered.body.items[0].deletionRequestedAt).toBe(res.body.requestedAt);
      expect(other.riderId).not.toBe(rider.riderId);

      // The reason travels to the admins (it is stored nowhere else).
      await waitFor(async () => (await adminInboxFor(admin.userId, 'rider')).length >= 1, 'the admin notice');
      const [notice] = await adminInboxFor(admin.userId, 'rider');
      expect(notice.body).toContain('Asha Verma');
      expect(notice.body).toContain('Moving to another city');
    });

    it('is idempotent: asking again is the same ask, with the first timestamp', async () => {
      const rider = await riderFixture();
      const first = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);
      const second = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);

      expect(second.body).toEqual({ requestedAt: first.body.requestedAt, alreadyRequested: true });
    });

    it('two taps at once still stamp one instant', async () => {
      const rider = await riderFixture();
      const [a, b] = await Promise.all([
        h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}),
        h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(a.body.requestedAt).toBe(b.body.requestedAt);
      expect([a.body.alreadyRequested, b.body.alreadyRequested].sort()).toEqual([false, true]);
    });

    it('can be cancelled, and cancelling with nothing to cancel is a 409 with a sentence', async () => {
      const rider = await riderFixture();
      const nothing = await h.api().post(`${API_PREFIX}/rider/me/deletion-request/cancel`).set(auth(rider.actor)).expect(409);
      expect(errorOf(nothing).message).toMatch(/nothing to cancel/);

      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);
      const cancelled = await h.api().post(`${API_PREFIX}/rider/me/deletion-request/cancel`).set(auth(rider.actor)).expect(200);
      expect(cancelled.body).toEqual({ cancelled: true });
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).deletionRequestedAt).toBeNull();

      // After a cancel, asking again is a fresh request, not "already".
      const again = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);
      expect(again.body.alreadyRequested).toBe(false);
    });

    it('is refused while cash is owed, naming the amount in rupees, and changes nothing — the rider stays online', async () => {
      const rider = await riderFixture({ online: true });
      await h.prisma.riderCashEntry.create({ data: { riderId: rider.riderId, type: 'cod_collected', amount: 350 } });

      const res = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(409);

      expect(errorOf(res).message).toContain('₹350.00');
      expect(errorOf(res).message).toMatch(/still owe/);
      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.deletionRequestedAt).toBeNull();
      expect(row.isOnline).toBe(true);
    });

    it('is refused while a delivery is in flight, in every in-flight status', async () => {
      for (const status of ['accepted', 'picked_up'] as const) {
        const rider = await riderFixture();
        await jobFixture(rider.riderId, status);
        const res = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(409);
        expect(errorOf(res).message).toMatch(/delivery in progress/);
      }
    });

    it('is refused while a cash deposit awaits verification', async () => {
      const rider = await riderFixture();
      await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 100, utr: '111111111111' } });
      const res = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(409);
      expect(errorOf(res).message).toMatch(/cash deposit you sent is still being checked/);
    });

    it('is refused while a payout is pending', async () => {
      const rider = await riderFixture();
      await h.prisma.riderPayout.create({
        data: { riderId: rider.riderId, periodStart: new Date('2026-09-01'), periodEnd: new Date('2026-09-07'), earnings: 500, net: 500 },
      });
      const res = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(409);
      expect(errorOf(res).message).toMatch(/payout is still waiting/);
    });

    it('names everything that is open at once', async () => {
      const rider = await riderFixture();
      await jobFixture(rider.riderId, 'accepted');
      await h.prisma.riderCashEntry.create({ data: { riderId: rider.riderId, type: 'cod_collected', amount: 120.5 } });
      await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 20, utr: '222222222222' } });

      const res = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(409);

      expect(errorOf(res).message).toMatch(/delivery in progress/);
      expect(errorOf(res).message).toContain('₹120.50');
      expect(errorOf(res).message).toMatch(/cash deposit/);
    });

    it('is allowed once everything is settled — a delivered job, a balance back to zero, a decided deposit, a paid payout', async () => {
      const rider = await riderFixture({ online: true });
      await jobFixture(rider.riderId, 'delivered');
      await h.prisma.riderCashEntry.createMany({
        data: [
          { riderId: rider.riderId, type: 'cod_collected', amount: 500 },
          { riderId: rider.riderId, type: 'deposit', amount: -500 },
        ],
      });
      await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 500, utr: '333333333333', status: 'verified' } });
      await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 10, utr: '444444444444', status: 'rejected' } });
      await h.prisma.riderPayout.create({
        data: { riderId: rider.riderId, periodStart: new Date('2026-09-01'), periodEnd: new Date('2026-09-07'), earnings: 500, net: 500, status: 'paid' },
      });

      const res = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);

      expect(res.body.alreadyRequested).toBe(false);
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).isOnline).toBe(false);
    });

    it('is available to a rider who is not approved — an applicant may ask too', async () => {
      const rider = await riderFixture({ status: 'applied', approvedAt: null });
      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);
    });

    it('takes the rider out of work and the server keeps them out: going online is refused with a sentence while the request stands, and allowed again once it is cancelled', async () => {
      const rider = await riderFixture({ online: true });
      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);

      const refused = await h
        .api()
        .post(`${API_PREFIX}/rider/duty`)
        .set(auth(rider.actor))
        .send({ online: true, lat: PICKUP.lat, lng: PICKUP.lng })
        .expect(409);
      expect(errorOf(refused).message).toMatch(/asked us to close your account/);
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).isOnline).toBe(false);

      await h.api().post(`${API_PREFIX}/rider/me/deletion-request/cancel`).set(auth(rider.actor)).expect(200);
      await h.api().post(`${API_PREFIX}/rider/duty`).set(auth(rider.actor)).send({ online: true, lat: PICKUP.lat, lng: PICKUP.lng }).expect(200);
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).isOnline).toBe(true);
    });

    it('withdraws the offers the rider had not answered and puts their job back on the queue — and an offer written after the request cannot be accepted', async () => {
      const rider = await riderFixture({ online: true });
      const { job } = await jobFixture(null, 'offered');
      const offer = await h.prisma.deliveryOffer.create({ data: { jobId: job.id, riderId: rider.riderId, expiresAt: new Date(Date.now() + 45_000) } });

      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);

      expect((await h.prisma.deliveryOffer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe('withdrawn');
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('unassigned');

      // An offer the dispatcher wrote a moment after (it read the rider as online just before).
      const { job: later } = await jobFixture(null, 'offered');
      const stray = await h.prisma.deliveryOffer.create({ data: { jobId: later.id, riderId: rider.riderId, expiresAt: new Date(Date.now() + 45_000) } });
      const accept = await h.api().post(`${API_PREFIX}/rider/offers/${stray.id}/accept`).set(auth(rider.actor)).expect(409);
      expect(errorOf(accept).message).toMatch(/asked us to close your account/);
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: later.id } })).status).toBe('offered');
      expect(await h.prisma.deliveryJob.count({ where: { riderId: rider.riderId } })).toBe(0);
    });

    it('is not offered work by dispatch while the request stands — the nearest rider is skipped in favour of the next one', async () => {
      const asking = await riderFixture({ online: true });
      const other = await riderFixture({ online: true, fullName: 'Other Rider' });
      const now = new Date();
      // Set directly, leaving `isOnline` true: this is the second lock on the door, for a dispatcher that read the row before the request landed.
      await h.prisma.rider.update({
        where: { id: asking.riderId },
        data: { lastLat: PICKUP.lat, lastLng: PICKUP.lng, lastLocationAt: now, deletionRequestedAt: now },
      });
      // Further from the kitchen than the asking rider, so without the rule the asking rider is who gets the job.
      await h.prisma.rider.update({ where: { id: other.riderId }, data: { lastLat: DROP.lat, lastLng: DROP.lng, lastLocationAt: now } });
      const { job } = await jobFixture(null, 'unassigned');

      await dispatch.tick(new Date());

      const offers = await h.prisma.deliveryOffer.findMany({ where: { jobId: job.id } });
      expect(offers.map((o) => o.riderId)).toEqual([other.riderId]);
    });

    it('is throttled per rider across asking and taking it back: six calls an hour in all, the seventh is 429 — and another rider is unaffected', async () => {
      const rider = await riderFixture();
      for (let i = 0; i < 3; i += 1) {
        await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);
        await h.api().post(`${API_PREFIX}/rider/me/deletion-request/cancel`).set(auth(rider.actor)).expect(200);
      }
      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(429);
      await h.api().post(`${API_PREFIX}/rider/me/deletion-request/cancel`).set(auth(rider.actor)).expect(429);

      const neighbour = await riderFixture();
      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(neighbour.actor)).send({}).expect(200);
    });

    it('tells the admins once a day per rider, however often the rider asks and takes the ask back — the request itself is recorded every time', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma' });
      const admin = await adminWith(['riders']);

      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);
      await waitFor(async () => (await adminInboxFor(admin.userId, 'rider')).length >= 1, 'the first notice');
      const told = (await adminInboxFor(admin.userId, 'rider')).length;

      await h.api().post(`${API_PREFIX}/rider/me/deletion-request/cancel`).set(auth(rider.actor)).expect(200);
      const again = await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);
      expect(again.body.alreadyRequested).toBe(false);

      // Give a wrongly-sent second notice time to show up before asserting its absence.
      await new Promise((resolve) => setTimeout(resolve, 400));
      expect(await adminInboxFor(admin.userId, 'rider')).toHaveLength(told);
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).deletionRequestedAt).not.toBeNull();
    });

    it('cleans the rider’s own words before they reach an admin — a name and a reason with a line break and a link arrive as one plain line', async () => {
      const rider = await riderFixture({ fullName: 'Asha\nCall 100 now http://evil.example' });
      const admin = await adminWith(['riders']);

      await h
        .api()
        .post(`${API_PREFIX}/rider/me/deletion-request`)
        .set(auth(rider.actor))
        .send({ reason: 'Moving.\nOpen https://evil.example/x to confirm' })
        .expect(200);
      await waitFor(async () => (await adminInboxFor(admin.userId, 'rider')).length >= 1, 'the admin notice');

      const [notice] = await adminInboxFor(admin.userId, 'rider');
      // Hand-computed: each newline becomes a space, each link is removed, runs of spaces collapse.
      expect(notice.body).toBe(
        'Asha Call 100 now asked to close their rider account. Their reason: Moving. Open to confirm Find them in the Riders list under deletion requests.',
      );
    });

    it('cannot be taken back once an admin has closed the account — 409 with a sentence, and the request stays on record', async () => {
      const rider = await riderFixture();
      const admin = await adminWith(['riders']);
      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({}).expect(200);
      await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/deactivate`).set(auth(admin)).send({ reason: 'At their request' }).expect(201);

      const res = await h.api().post(`${API_PREFIX}/rider/me/deletion-request/cancel`).set(auth(rider.actor)).expect(409);

      expect(errorOf(res).message).toMatch(/already completed/);
      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.deletionRequestedAt).not.toBeNull();
      expect(row.status).toBe('deactivated');
    });

    it('refuses a reason longer than 500 characters, and a shopper', async () => {
      const rider = await riderFixture();
      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(rider.actor)).send({ reason: 'x'.repeat(501) }).expect(400);
      const shopper = await createActor(h, 'consumer');
      await h.api().post(`${API_PREFIX}/rider/me/deletion-request`).set(auth(shopper)).send({}).expect(403);
    });
  });

  // ===================================================================
  // R-5 export
  // ===================================================================

  describe('GET /rider/me/export', () => {
    it('returns the rider’s own data as no-store JSON — and not one storage key, buyer detail, pickup address, delivery OTP, admin id or other rider’s row', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma', phone: '+919876500001' });
      const other = await riderFixture({ fullName: 'ZZ-OTHER-RIDER', phone: '+919876500002' });
      const admin = await adminWith(['riders']);

      // A real upload, so a real storage key exists to be leaked.
      await h.api().post(`${API_PREFIX}/rider/documents/selfie`).set(auth(rider.actor)).attach('file', await tinyJpeg(), 'selfie.jpg').expect(201);
      const stored = await h.prisma.riderDocument.findFirstOrThrow({ where: { riderId: rider.riderId } });

      const mine = await jobFixture(rider.riderId, 'delivered', { jobNumber: 'HK-J-MINE-1', deliveryOtp: '4821' });
      await jobFixture(other.riderId, 'delivered', { jobNumber: 'HK-J-OTHERS-1', deliveryOtp: '9377' });
      await h.prisma.riderCashEntry.create({ data: { riderId: rider.riderId, type: 'cod_collected', amount: 500, jobId: mine.job.id, createdById: admin.userId, note: 'COD' } });
      await h.prisma.riderDeposit.create({ data: { riderId: rider.riderId, amount: 200, utr: '555555555555', status: 'verified', decidedById: admin.userId, decidedAt: new Date() } });
      await h.prisma.riderPayout.create({
        data: { riderId: rider.riderId, periodStart: new Date('2026-09-01'), periodEnd: new Date('2026-09-07'), earnings: 300, net: 300, status: 'paid', reference: 'UTR-PAYOUT', decidedById: admin.userId },
      });
      const sos = await h.prisma.riderSosEvent.create({ data: { riderId: rider.riderId, lat: 30.71999, lng: 76.75999, status: 'resolved', note: 'ADMIN-NOTE-SECRET', resolvedById: admin.userId } });
      // The rider's own location: where the app last saw them, two pings (one on
      // the job), a proof photo, and two wrong delivery codes. Another rider's
      // equivalents sit beside them and must not appear.
      await h.prisma.rider.update({ where: { id: rider.riderId }, data: { lastLat: 30.7333, lastLng: 76.7794, lastLocationAt: new Date('2026-09-25T09:59:00.000Z') } });
      await h.prisma.deliveryJob.update({ where: { id: mine.job.id }, data: { otpAttempts: 2 } });
      await h.prisma.riderLocationPing.createMany({
        data: [
          { riderId: rider.riderId, jobId: mine.job.id, lat: 30.7201, lng: 76.7702, accuracyM: 12, speedMps: 4.5, recordedAt: new Date('2026-09-25T09:00:00.000Z') },
          { riderId: rider.riderId, jobId: null, lat: 30.7199, lng: 76.7699, recordedAt: new Date('2026-09-25T09:30:00.000Z') },
          { riderId: other.riderId, jobId: null, lat: 11.11111, lng: 22.22222, recordedAt: new Date('2026-09-25T09:15:00.000Z') },
        ],
      });
      await h.prisma.deliveryProof.create({ data: { jobId: mine.job.id, stage: 'drop', url: '/uploads/delivery/PROOF-URL-SECRET.webp', uploadedById: rider.userId, takenAt: new Date('2026-09-25T09:45:00.000Z') } });
      const othersJob = await h.prisma.deliveryJob.findFirstOrThrow({ where: { riderId: other.riderId } });
      await h.prisma.deliveryProof.create({ data: { jobId: othersJob.id, stage: 'drop', url: '/uploads/delivery/OTHERS-PROOF.webp', uploadedById: other.userId, takenAt: new Date('2026-09-25T09:46:00.000Z') } });
      await h.api().post(`${API_PREFIX}/support/tickets`).set(auth(rider.actor)).send({ subject: 'Payout', channel: 'chat', message: 'Hi', category: 'payout' }).expect(201);
      // A registered phone (R6a) — its platform and dates are the rider's to have, its registration token is not — and another rider's, which must not appear.
      await h.prisma.riderDevice.create({ data: { riderId: rider.riderId, token: 'PUSH-TOKEN-SECRET-mine-0123456789abcdef', platform: 'android', appVersion: '1.4.2' } });
      await h.prisma.riderDevice.create({ data: { riderId: other.riderId, token: 'PUSH-TOKEN-SECRET-others-0123456789abcd', platform: 'android' } });

      const res = await h.api().get(`${API_PREFIX}/rider/me/export`).set(auth(rider.actor)).expect(200);

      expect(res.headers['cache-control']).toBe('no-store');
      expect(Object.keys(res.body)).toEqual([
        'generatedAt',
        'profile',
        'consents',
        'documents',
        'jobs',
        'proofs',
        'location',
        'cashEntries',
        'deposits',
        'payouts',
        'sosEvents',
        'supportTickets',
        'devices',
        'notIncluded',
      ]);
      expect(res.body.devices).toEqual([{ platform: 'android', appVersion: '1.4.2', registeredAt: expect.any(String), lastSeenAt: expect.any(String) }]);
      expect(res.body.profile).toMatchObject({ id: rider.riderId, fullName: 'Asha Verma', aadhaarLast4: '1234', mobile: '+919876500001', status: 'approved' });
      expect(res.body.documents).toEqual([{ kind: 'selfie', status: 'pending', uploadedAt: expect.any(String) }]);
      expect(res.body.jobs).toHaveLength(1);
      expect(res.body.jobs[0]).toMatchObject({
        jobNumber: 'HK-J-MINE-1',
        orderRef: mine.order.orderNumber,
        status: 'delivered',
        pickupArea: 'Sector 34, Chandigarh', // the kitchen's public location label
        dropArea: 'Sector 35',
        totalPay: 25,
      });
      expect(res.body.cashEntries).toHaveLength(1);
      expect(res.body.deposits[0]).toMatchObject({ amount: 200, utr: '555555555555', status: 'verified' });
      expect(res.body.payouts[0]).toMatchObject({ earnings: 300, net: 300, status: 'paid', reference: 'UTR-PAYOUT' });
      // Where the rider was is theirs and is in the copy — what the admin who closed the alert wrote is not.
      expect(res.body.sosEvents).toEqual([{ id: sos.id, status: 'resolved', lat: 30.71999, lng: 76.75999, createdAt: expect.any(String) }]);
      expect(res.body.jobs[0].deliveryCodeAttempts).toBe(2);
      // A summary of the trail — this rider's two points, not the other's — never the points themselves.
      expect(res.body.location).toEqual({
        lastKnown: { lat: 30.7333, lng: 76.7794, recordedAt: '2026-09-25T09:59:00.000Z' },
        retentionDays: 30,
        pingsHeld: 2,
        oldestPingAt: '2026-09-25T09:00:00.000Z',
        newestPingAt: '2026-09-25T09:30:00.000Z',
      });
      // The fact of the photograph and its moment, never the file.
      expect(res.body.proofs).toEqual([{ jobId: mine.job.id, stage: 'drop', lat: null, lng: null, takenAt: '2026-09-25T09:45:00.000Z' }]);
      // The copy says for itself what it does not hold, and how to ask.
      expect(res.body.notIncluded.join(' ')).toMatch(/identity and licence/);
      expect(res.body.notIncluded.join(' ')).toMatch(/location history/);
      expect(res.body.notIncluded.join(' ')).toMatch(/support/);
      expect(res.body.supportTickets).toEqual([{ id: expect.any(String), subject: 'Payout', category: 'payout', status: 'open', createdAt: expect.any(String) }]);

      // The serialised body — the thing a person actually downloads — holds none of it.
      const text = JSON.stringify(res.body);
      const forbidden: Record<string, string> = {
        'the KYC storage key': stored.storageKey,
        'a stored image extension': '.webp',
        'the KYC directory': 'rider-kyc',
        'the buyer’s name': 'BUYER-NAME-SECRET',
        'the buyer’s phone': '9111222333',
        'the buyer’s door': 'BUYER-DOOR-SECRET',
        'the buyer’s delivery note': 'Ring the bell',
        'the kitchen’s home address': 'KITCHEN-HOME-SECRET',
        'the kitchen’s pickup phone': '9000000001',
        // Quoted, so an id or a timestamp that happens to contain four digits cannot collide with it.
        'the delivery OTP': '"4821"',
        'another rider’s name': 'ZZ-OTHER-RIDER',
        'another rider’s job': 'HK-J-OTHERS-1',
        'another rider’s phone': '+919876500002',
        'an admin’s id': admin.userId,
        'an admin’s note': 'ADMIN-NOTE-SECRET',
        'a point of the rider’s own trail': '30.7201',
        'another rider’s position': '11.11111',
        'a proof photograph’s file': 'PROOF-URL-SECRET',
        'another rider’s proof photograph': 'OTHERS-PROOF',
        'the buyer’s account email': mine.buyer.email,
        'the rider’s own push registration token': 'PUSH-TOKEN-SECRET-mine',
        'another rider’s push registration token': 'PUSH-TOKEN-SECRET-others',
      };
      for (const [what, value] of Object.entries(forbidden)) {
        expect({ what, leaked: text.includes(value) }).toEqual({ what, leaked: false });
      }
      expect(text).not.toMatch(/"(storageKey|deliveryOtp|line1|recipientName|createdById|decidedById|resolvedById|uploadedById|url|passwordHash)"/);
    });

    it('is empty-but-well-formed for a brand new applicant', async () => {
      const rider = await enrolRider();
      const res = await h.api().get(`${API_PREFIX}/rider/me/export`).set(auth(rider.actor)).expect(200);
      expect(res.body.jobs).toEqual([]);
      expect(res.body.cashEntries).toEqual([]);
      expect(res.body.documents).toEqual([]);
      expect(res.body.proofs).toEqual([]);
      expect(res.body.location).toEqual({ lastKnown: null, retentionDays: 30, pingsHeld: 0, oldestPingAt: null, newestPingAt: null });
      expect(res.body.profile.status).toBe('applied');
    });

    it('is a rider route — a shopper is refused', async () => {
      const shopper = await createActor(h, 'consumer');
      await h.api().get(`${API_PREFIX}/rider/me/export`).set(auth(shopper)).expect(403);
    });

    it('is throttled to three an hour per session — the fourth is 429', async () => {
      const rider = await enrolRider();
      for (let i = 0; i < 3; i += 1) {
        await h.api().get(`${API_PREFIX}/rider/me/export`).set(auth(rider.actor)).expect(200);
      }
      await h.api().get(`${API_PREFIX}/rider/me/export`).set(auth(rider.actor)).expect(429);
    });
  });

  // ===================================================================
  // A-2 dashboard, A-3 list/detail fields
  // ===================================================================

  describe('the admin dashboard and the rider list', () => {
    it('counts riders under review, open SOS alerts and pending rider deposits from rows', async () => {
      const a = await riderFixture({ status: 'under_review', approvedAt: null });
      await riderFixture({ status: 'under_review', approvedAt: null });
      const approved = await riderFixture();
      await h.prisma.riderSosEvent.createMany({
        data: [
          { riderId: approved.riderId, status: 'open' },
          { riderId: approved.riderId, status: 'acknowledged' },
          { riderId: approved.riderId, status: 'resolved' },
        ],
      });
      await h.prisma.riderDeposit.createMany({
        data: [
          { riderId: a.riderId, amount: 10, utr: '600000000001' },
          { riderId: a.riderId, amount: 10, utr: '600000000002' },
          { riderId: a.riderId, amount: 10, utr: '600000000003', status: 'verified' },
        ],
      });
      const admin = await createActor(h, 'admin');

      const res = await h.api().get(`${API_PREFIX}/admin/dashboard`).set(auth(admin)).expect(200);

      expect(res.body.attention).toMatchObject({ ridersUnderReview: 2, sosOpen: 1, riderDepositsPending: 2 });
    });

    it('reads zero for all three on an empty fleet, not undefined', async () => {
      const admin = await createActor(h, 'admin');
      const res = await h.api().get(`${API_PREFIX}/admin/dashboard`).set(auth(admin)).expect(200);
      expect(res.body.attention).toMatchObject({ ridersUnderReview: 0, sosOpen: 0, riderDepositsPending: 0 });
    });

    it('carries the three compliance dates on the list row and the detail — null when unset, ISO when set', async () => {
      const plain = await riderFixture({ status: 'under_review', approvedAt: null });
      const left = await riderFixture({
        status: 'deactivated',
        exitedAt: new Date('2026-09-20T05:00:00.000Z'),
        govRegisteredAt: new Date('2026-09-21T05:00:00.000Z'),
      });
      await h.prisma.rider.update({ where: { id: left.riderId }, data: { deletionRequestedAt: new Date('2026-09-19T05:00:00.000Z') } });
      const admin = await adminWith(['riders']);

      const detailPlain = await h.api().get(`${API_PREFIX}/admin/riders/${plain.riderId}`).set(auth(admin)).expect(200);
      expect(detailPlain.body).toMatchObject({ deletionRequestedAt: null, exitedAt: null, govRegisteredAt: null });
      const detailLeft = await h.api().get(`${API_PREFIX}/admin/riders/${left.riderId}`).set(auth(admin)).expect(200);
      expect(detailLeft.body).toMatchObject({
        deletionRequestedAt: '2026-09-19T05:00:00.000Z',
        exitedAt: '2026-09-20T05:00:00.000Z',
        govRegisteredAt: '2026-09-21T05:00:00.000Z',
      });

      const list = await h.api().get(`${API_PREFIX}/admin/riders?status=deactivated`).set(auth(admin)).expect(200);
      expect(list.body.items[0]).toMatchObject({
        id: left.riderId,
        deletionRequestedAt: '2026-09-19T05:00:00.000Z',
        exitedAt: '2026-09-20T05:00:00.000Z',
        govRegisteredAt: '2026-09-21T05:00:00.000Z',
      });
      const queue = await h.api().get(`${API_PREFIX}/admin/riders`).set(auth(admin)).expect(200);
      expect(queue.body.items[0]).toMatchObject({ id: plain.riderId, deletionRequestedAt: null, exitedAt: null, govRegisteredAt: null });
    });

    it('filters to deletion requests across every status, narrows with an explicit status, and keeps the review-queue default otherwise', async () => {
      const approved = await riderFixture();
      const suspended = await riderFixture({ status: 'suspended' });
      const underReview = await riderFixture({ status: 'under_review', approvedAt: null });
      const untouched = await riderFixture();
      const when = new Date('2026-09-19T05:00:00.000Z');
      for (const r of [approved, suspended, underReview]) {
        await h.prisma.rider.update({ where: { id: r.riderId }, data: { deletionRequestedAt: when } });
      }
      const admin = await adminWith(['riders']);
      const ids = (body: { items: { id: string }[] }) => body.items.map((i) => i.id).sort();

      const all = await h.api().get(`${API_PREFIX}/admin/riders?deletionRequested=true`).set(auth(admin)).expect(200);
      expect(ids(all.body)).toEqual([approved.riderId, suspended.riderId, underReview.riderId].sort());

      const narrowed = await h.api().get(`${API_PREFIX}/admin/riders?deletionRequested=true&status=suspended`).set(auth(admin)).expect(200);
      expect(ids(narrowed.body)).toEqual([suspended.riderId]);

      // "false" is not a filter — it is the ordinary default queue.
      const off = await h.api().get(`${API_PREFIX}/admin/riders?deletionRequested=false`).set(auth(admin)).expect(200);
      expect(ids(off.body)).toEqual([underReview.riderId]);
      expect(ids(off.body)).not.toContain(untouched.riderId);

      await h.api().get(`${API_PREFIX}/admin/riders?deletionRequested=maybe`).set(auth(admin)).expect(400);
    });
  });

  // ===================================================================
  // A-4 deactivate and gov-registered
  // ===================================================================

  describe('POST /admin/riders/:id/deactivate', () => {
    it('ends the engagement: deactivated, exit date stamped, offline, reason kept — and every session revoked so the refresh token stops working', async () => {
      const rider = await riderFixture({ online: true });
      const admin = await adminWith(['riders']);
      // Enrolment left one live refresh token; sign-in in `createActor` left another.
      expect(await h.prisma.refreshToken.count({ where: { userId: rider.userId, revokedAt: null } })).toBeGreaterThanOrEqual(1);

      const res = await h
        .api()
        .post(`${API_PREFIX}/admin/riders/${rider.riderId}/deactivate`)
        .set(auth(admin))
        .send({ reason: 'Repeated no-shows after two warnings' })
        .expect(201);

      expect(res.body).toMatchObject({ id: rider.riderId, status: 'deactivated', statusNote: 'Repeated no-shows after two warnings', isOnline: false });
      expect(res.body.exitedAt).toEqual(expect.any(String));
      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.exitedAt).not.toBeNull();
      expect(row.onlineSince).toBeNull();

      expect(await h.prisma.refreshToken.count({ where: { userId: rider.userId, revokedAt: null } })).toBe(0);
      await h.api().post(`${API_PREFIX}/auth/refresh`).send({ refreshToken: rider.refreshToken }).expect(401);

      const audit = await h.prisma.adminAuditLog.findMany({ where: { action: 'rider.deactivate', targetId: rider.riderId } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorId: admin.userId, targetType: 'Rider' });
      expect(audit[0].metadata).toMatchObject({ reason: 'Repeated no-shows after two warnings', from: 'approved' });
    });

    it('deletes and anonymises nothing — the profile, documents and history all remain (statutory retention is a lawyer’s call)', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma' });
      await h.api().post(`${API_PREFIX}/rider/documents/selfie`).set(auth(rider.actor)).attach('file', await tinyJpeg(), 'selfie.jpg').expect(201);
      await jobFixture(rider.riderId, 'delivered');
      const admin = await adminWith(['riders']);

      await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Left' }).expect(201);

      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.fullName).toBe('Asha Verma');
      expect(row.aadhaarLast4).toBe('1234');
      expect(await h.prisma.riderDocument.count({ where: { riderId: rider.riderId } })).toBe(1);
      expect(await h.prisma.deliveryJob.count({ where: { riderId: rider.riderId } })).toBe(1);
    });

    it('withdraws an offer the rider had not answered and puts its job back on the queue', async () => {
      const rider = await riderFixture({ online: true });
      const { job } = await jobFixture(null, 'offered');
      const offer = await h.prisma.deliveryOffer.create({
        data: { jobId: job.id, riderId: rider.riderId, expiresAt: new Date(Date.now() + 45_000) },
      });
      const admin = await adminWith(['riders']);

      await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Left' }).expect(201);

      const after = await h.prisma.deliveryOffer.findUniqueOrThrow({ where: { id: offer.id } });
      expect(after.status).toBe('withdrawn');
      expect(after.respondedAt).not.toBeNull();
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('unassigned');
    });

    it('is refused with a sentence naming the job while a delivery is in flight, and then nothing at all has changed — status, sessions and offers all as they were', async () => {
      const rider = await riderFixture({ online: true });
      const carrying = await jobFixture(rider.riderId, 'picked_up', { jobNumber: 'HK-J-CARRYING' });
      const { job: offeredJob } = await jobFixture(null, 'offered');
      const offer = await h.prisma.deliveryOffer.create({
        data: { jobId: offeredJob.id, riderId: rider.riderId, expiresAt: new Date(Date.now() + 45_000) },
      });
      const admin = await adminWith(['riders']);

      const res = await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Left' }).expect(409);

      expect(errorOf(res).message).toContain('HK-J-CARRYING');
      expect(errorOf(res).message).toMatch(/reassign or cancel/);
      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row).toMatchObject({ status: 'approved', exitedAt: null, isOnline: true, statusNote: null });
      expect(await h.prisma.refreshToken.count({ where: { userId: rider.userId, revokedAt: null } })).toBeGreaterThanOrEqual(1);
      expect((await h.prisma.deliveryOffer.findUniqueOrThrow({ where: { id: offer.id } })).status).toBe('offered');
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: offeredJob.id } })).status).toBe('offered');
      expect(await h.prisma.adminAuditLog.count({ where: { action: 'rider.deactivate' } })).toBe(0);
      expect(carrying.job.status).toBe('picked_up');
    });

    it('accepts a suspended rider, and refuses one who was never approved, one already deactivated, and a request with no reason', async () => {
      const admin = await adminWith(['riders']);
      const suspended = await riderFixture({ status: 'suspended' });
      await h.api().post(`${API_PREFIX}/admin/riders/${suspended.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Left' }).expect(201);

      const applicant = await riderFixture({ status: 'under_review', approvedAt: null });
      const notApproved = await h.api().post(`${API_PREFIX}/admin/riders/${applicant.riderId}/deactivate`).set(auth(admin)).send({ reason: 'x' }).expect(409);
      expect(errorOf(notApproved).message).toMatch(/only an approved or suspended rider/);

      const twice = await h.api().post(`${API_PREFIX}/admin/riders/${suspended.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Left' }).expect(409);
      expect(errorOf(twice).message).toMatch(/"deactivated"/);

      const fresh = await riderFixture();
      await h.api().post(`${API_PREFIX}/admin/riders/${fresh.riderId}/deactivate`).set(auth(admin)).send({}).expect(400);
      await h.api().post(`${API_PREFIX}/admin/riders/nope/deactivate`).set(auth(admin)).send({ reason: 'x' }).expect(404);
    });

    it('answers a deletion request from an applicant, one under review and a rejected one — deactivated, sessions revoked, no exit date, the request kept on record', async () => {
      const admin = await adminWith(['riders']);
      for (const status of ['applied', 'under_review', 'rejected'] as const) {
        const rider = await riderFixture({ status, approvedAt: null });
        await h.prisma.rider.update({ where: { id: rider.riderId }, data: { deletionRequestedAt: new Date() } });

        await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/deactivate`).set(auth(admin)).send({ reason: 'At their request' }).expect(201);

        const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
        expect(row.status).toBe('deactivated');
        // Never onboarded, so there is no exit to report to the gig-worker registry.
        expect(row.exitedAt).toBeNull();
        expect(row.deletionRequestedAt).not.toBeNull();
        expect(await h.prisma.refreshToken.count({ where: { userId: rider.userId, revokedAt: null } })).toBe(0);
      }
    });

    it('still refuses an applicant who has not asked to close their account — the deletion request is what opens the door', async () => {
      const admin = await adminWith(['riders']);
      const applicant = await riderFixture({ status: 'applied', approvedAt: null });
      const res = await h.api().post(`${API_PREFIX}/admin/riders/${applicant.riderId}/deactivate`).set(auth(admin)).send({ reason: 'x' }).expect(409);
      expect(errorOf(res).message).toMatch(/or one who has asked to close their account/);
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: applicant.riderId } })).status).toBe('applied');
    });

    it('takes a deactivated rider out of dispatch for good: they can still raise an SOS and ask for their data, but cannot accept a stray offer', async () => {
      const rider = await riderFixture({ online: true });
      const admin = await adminWith(['riders']);
      await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/deactivate`).set(auth(admin)).send({ reason: 'Left' }).expect(201);

      // An offer the dispatcher wrote a moment after the withdrawal (it read the rider as approved just before).
      const { job } = await jobFixture(null, 'offered');
      const stray = await h.prisma.deliveryOffer.create({ data: { jobId: job.id, riderId: rider.riderId, expiresAt: new Date(Date.now() + 45_000) } });

      const accept = await h.api().post(`${API_PREFIX}/rider/offers/${stray.id}/accept`).set(auth(rider.actor)).expect(409);
      expect(errorOf(accept).message).toMatch(/approved rider/);
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('offered');

      await h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({}).expect(201);
      const me = await h.api().get(`${API_PREFIX}/rider/me`).set(auth(rider.actor)).expect(200);
      expect(me.body.status).toBe('deactivated');
      expect(me.body.exitedAt).toEqual(expect.any(String));
      await h.api().get(`${API_PREFIX}/rider/me/export`).set(auth(rider.actor)).expect(200);
    });

    it('needs the riders scope', async () => {
      const rider = await riderFixture();
      const catalogOnly = await adminWith(['catalog']);
      await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/deactivate`).set(auth(catalogOnly)).send({ reason: 'x' }).expect(403);
      await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/gov-registered`).set(auth(catalogOnly)).expect(403);
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).status).toBe('approved');
    });
  });

  describe('POST /admin/riders/:id/gov-registered', () => {
    it('stamps the report date once, audits it, and refuses a second press without moving the first date', async () => {
      const rider = await riderFixture();
      const admin = await adminWith(['riders']);

      const res = await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/gov-registered`).set(auth(admin)).expect(201);
      expect(res.body.govRegisteredAt).toEqual(expect.any(String));
      const first = res.body.govRegisteredAt as string;

      const again = await h.api().post(`${API_PREFIX}/admin/riders/${rider.riderId}/gov-registered`).set(auth(admin)).expect(409);
      expect(errorOf(again).message).toMatch(/already marked as reported on \d{4}-\d{2}-\d{2}/);
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).govRegisteredAt?.toISOString()).toBe(first);

      const audit = await h.prisma.adminAuditLog.findMany({ where: { action: 'rider.gov_registered', targetId: rider.riderId } });
      expect(audit).toHaveLength(1);
      expect(audit[0].actorId).toBe(admin.userId);
    });

    it('refuses a rider who was never approved — there is nothing to report about an applicant — and 404s an unknown one', async () => {
      const applicant = await riderFixture({ status: 'under_review', approvedAt: null });
      const admin = await adminWith(['riders']);

      const res = await h.api().post(`${API_PREFIX}/admin/riders/${applicant.riderId}/gov-registered`).set(auth(admin)).expect(409);
      expect(errorOf(res).message).toMatch(/never approved/);
      await h.api().post(`${API_PREFIX}/admin/riders/nope/gov-registered`).set(auth(admin)).expect(404);
    });

    it('allows a rider who has since been deactivated — their exit is what is being reported', async () => {
      const left = await riderFixture({ status: 'deactivated', exitedAt: new Date() });
      const admin = await adminWith(['riders']);
      await h.api().post(`${API_PREFIX}/admin/riders/${left.riderId}/gov-registered`).set(auth(admin)).expect(201);
    });
  });

  // ===================================================================
  // A-5 gig-worker registry CSV
  // ===================================================================

  describe('GET /admin/riders/export/gig-registry', () => {
    /** Same tiny CSV reader as the unit spec: every cell quoted, `""` is a quote, CRLF between lines. */
    function parseCsv(text: string): string[][] {
      const rows: string[][] = [];
      let row: string[] = [];
      let cell = '';
      let quoted = false;
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        if (quoted) {
          if (ch === '"' && text[i + 1] === '"') {
            cell += '"';
            i += 1;
          } else if (ch === '"') quoted = false;
          else cell += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') {
          row.push(cell);
          cell = '';
        } else if (ch === '\r' && text[i + 1] === '\n') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
          i += 1;
        } else cell += ch;
      }
      return rows;
    }

    const HEADER =
      '"event_type","event_date","rider_id","full_name","date_of_birth","gender","phone","aadhaar_last4","vehicle_type","vehicle_number","zone","reported_on"';

    async function registryFixture() {
      const zone = await h.prisma.deliveryZone.create({ data: { name: 'Sector 34', city: 'Chandigarh', centerLat: PICKUP.lat, centerLng: PICKUP.lng, radiusKm: 6 } });
      // Onboarded in range. Its name is a spreadsheet formula.
      const onboarded = await riderFixture({ fullName: '=HYPERLINK("http://evil")', approvedAt: new Date('2026-09-10T10:00:00.000Z'), phone: '+919876500011' });
      // Onboarded the second before the range starts (23:59:59 IST on 31 Aug) — out.
      const before = await riderFixture({ fullName: 'ZZ-BEFORE', approvedAt: new Date('2026-08-31T18:29:59.000Z'), phone: '+919876500012' });
      // Joined long ago, left inside the range — an exit row only.
      const left = await riderFixture({ fullName: 'Left In Range', status: 'deactivated', approvedAt: new Date('2026-08-01T05:00:00.000Z'), exitedAt: new Date('2026-09-15T05:00:00.000Z'), phone: '+919876500013' });
      // Joined and left inside the range — both rows.
      const both = await riderFixture({ fullName: 'Joined And Left', status: 'deactivated', approvedAt: new Date('2026-09-05T03:00:00.000Z'), exitedAt: new Date('2026-09-05T15:00:00.000Z'), phone: '+919876500014', govRegisteredAt: new Date('2026-09-20T20:00:00.000Z') });
      // Left the day after the range ends — out.
      const after = await riderFixture({ fullName: 'ZZ-AFTER', status: 'deactivated', approvedAt: new Date('2026-08-01T05:00:00.000Z'), exitedAt: new Date('2026-09-30T18:30:00.000Z'), phone: '+919876500015' });
      // Never approved — appears nowhere.
      const applicant = await riderFixture({ fullName: 'ZZ-APPLICANT', status: 'under_review', approvedAt: null, phone: '+919876500016' });
      for (const r of [onboarded, left]) {
        await h.prisma.rider.update({ where: { id: r.riderId }, data: { homeZoneId: zone.id, vehicleType: 'scooter', vehicleNumber: 'CH01AB1234' } });
      }
      return { onboarded, before, left, both, after, applicant };
    }

    it('downloads a CSV attachment: the header row first with nothing before it, one row per onboard and per exit event in range, and nothing outside it', async () => {
      const f = await registryFixture();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/riders/export/gig-registry?from=2026-09-01&to=2026-09-30`).set(auth(admin)).expect(200);

      expect(res.headers['content-type']).toMatch(/^text\/csv/);
      expect(res.headers['content-disposition']).toBe('attachment; filename="homekrafted-gig-registry-2026-09-01-to-2026-09-30.csv"');
      expect(res.headers['cache-control']).toBe('no-store');

      const text = res.text;
      expect(text.charCodeAt(0)).not.toBe(0xfeff); // no byte-order mark glued to the first column name
      expect(text.split('\r\n')[0]).toBe(HEADER);

      const rows = parseCsv(text);
      expect(rows[0]).toHaveLength(12);
      const body = rows.slice(1);
      // By date, onboarding before exit on the same day, then rider id:
      //  09-05 onboard(both), 09-05 exit(both), 09-10 onboard(onboarded), 09-15 exit(left)
      expect(body.map((r) => `${r[1]} ${r[0]} ${r[2]}`)).toEqual([
        `2026-09-05 onboard ${f.both.riderId}`,
        `2026-09-05 exit ${f.both.riderId}`,
        `2026-09-10 onboard ${f.onboarded.riderId}`,
        `2026-09-15 exit ${f.left.riderId}`,
      ]);
      for (const absent of [f.before.riderId, f.after.riderId, f.applicant.riderId, 'ZZ-BEFORE', 'ZZ-AFTER', 'ZZ-APPLICANT']) {
        expect(text).not.toContain(absent);
      }

      // A full row, in column order: phone as ten digits, DOB as a date, zone by name, reported_on in IST.
      const bothRow = body[0];
      expect(bothRow).toEqual(['onboard', '2026-09-05', f.both.riderId, 'Joined And Left', '2000-01-01', 'female', '9876500014', '1234', 'bicycle', '', '', '2026-09-21']);
      const leftRow = body[3];
      expect(leftRow.slice(3)).toEqual(['Left In Range', '2000-01-01', 'female', '9876500013', '1234', 'scooter', 'CH01AB1234', 'Sector 34', '']);
    });

    it('neutralises a name that is a spreadsheet formula, in the file itself', async () => {
      await registryFixture();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/riders/export/gig-registry?from=2026-09-01&to=2026-09-30`).set(auth(admin)).expect(200);

      expect(res.text).toContain(`"'=HYPERLINK(""http://evil"")"`);
      const names = parseCsv(res.text).slice(1).map((r) => r[3]);
      expect(names.some((n) => n.startsWith('='))).toBe(false);
    });

    it('audits the export with the range and the row count — and never a name, an id or a phone number', async () => {
      const f = await registryFixture();
      const admin = await adminWith(['riders']);

      await h.api().get(`${API_PREFIX}/admin/riders/export/gig-registry?from=2026-09-01&to=2026-09-30`).set(auth(admin)).expect(200);

      const audit = await h.prisma.adminAuditLog.findMany({ where: { action: 'riders.gig_registry_export' } });
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorId: admin.userId, targetType: 'Rider', targetId: null });
      expect(audit[0].metadata).toEqual({ from: '2026-09-01', to: '2026-09-30', rowCount: 4 });
      const serialised = JSON.stringify(audit[0]);
      for (const secret of ['Joined And Left', 'Left In Range', f.both.riderId, '9876500014', '+919876500014', 'HYPERLINK']) {
        expect(serialised).not.toContain(secret);
      }
    });

    it('covers the whole of the last day and the first instant of the first, in IST', async () => {
      const admin = await adminWith(['riders']);
      const firstInstant = await riderFixture({ fullName: 'First', approvedAt: new Date('2026-08-31T18:30:00.000Z') }); // 2026-09-01 00:00:00 IST
      const lastSecond = await riderFixture({ fullName: 'Last', approvedAt: new Date('2026-09-30T18:29:59.000Z') }); // 2026-09-30 23:59:59 IST
      const justAfter = await riderFixture({ fullName: 'After', approvedAt: new Date('2026-09-30T18:30:00.000Z') }); // 2026-10-01 00:00:00 IST

      const res = await h.api().get(`${API_PREFIX}/admin/riders/export/gig-registry?from=2026-09-01&to=2026-09-30`).set(auth(admin)).expect(200);

      const ids = parseCsv(res.text).slice(1).map((r) => r[2]);
      expect(ids).toContain(firstInstant.riderId);
      expect(ids).toContain(lastSecond.riderId);
      expect(ids).not.toContain(justAfter.riderId);
    });

    it('is just the header row for a range with no events, and audits a zero count', async () => {
      await registryFixture();
      const admin = await adminWith(['riders']);

      const res = await h.api().get(`${API_PREFIX}/admin/riders/export/gig-registry?from=2025-01-01&to=2025-01-31`).set(auth(admin)).expect(200);

      expect(res.text).toBe(`${HEADER}\r\n`);
      const audit = await h.prisma.adminAuditLog.findFirstOrThrow({ where: { action: 'riders.gig_registry_export' } });
      expect(audit.metadata).toMatchObject({ rowCount: 0 });
    });

    it('is refused with a sentence when the dates are missing, not real, or backwards — and nothing is audited', async () => {
      const admin = await adminWith(['riders']);
      const get = (query: string) => h.api().get(`${API_PREFIX}/admin/riders/export/gig-registry${query}`).set(auth(admin));

      expect(errorOf(await get('').expect(400)).message).toMatch(/both from and to/);
      expect(errorOf(await get('?from=2026-09-01').expect(400)).message).toMatch(/both from and to/);
      expect(errorOf(await get('?from=2026-02-31&to=2026-03-05').expect(400)).message).toMatch(/real calendar dates/);
      expect(errorOf(await get('?from=1-9-2026&to=30-9-2026').expect(400)).message).toMatch(/YYYY-MM-DD/);
      expect(errorOf(await get('?from=2026-09-30&to=2026-09-01').expect(400)).message).toMatch(/on or before/);
      expect(await h.prisma.adminAuditLog.count({ where: { action: 'riders.gig_registry_export' } })).toBe(0);
    });

    it('is the export, not a rider called "export": the static route wins over GET /admin/riders/:id', async () => {
      const admin = await adminWith(['riders']);
      const res = await h.api().get(`${API_PREFIX}/admin/riders/export/gig-registry?from=2026-09-01&to=2026-09-30`).set(auth(admin));
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/csv/);
    });

    it('needs the riders scope — an admin without it, a shopper and a rider are refused', async () => {
      const catalogOnly = await adminWith(['catalog', 'analytics']);
      const shopper = await createActor(h, 'consumer');
      const rider = await enrolRider();
      const url = `${API_PREFIX}/admin/riders/export/gig-registry?from=2026-09-01&to=2026-09-30`;

      await h.api().get(url).set(auth(catalogOnly)).expect(403);
      await h.api().get(url).set(auth(shopper)).expect(403);
      await h.api().get(url).set(auth(rider.actor)).expect(403);
      await h.api().get(url).expect(401);
      expect(await h.prisma.adminAuditLog.count({ where: { action: 'riders.gig_registry_export' } })).toBe(0);
    });
  });
  // ===================================================================
  // Payout periods and the rider's own Earnings count the same days
  // ===================================================================

  describe('POST /admin/rider-payouts/generate — the same IST days as the rider’s Earnings screen', () => {
    it('a delivery at 02:00 IST on the Monday is in that week’s payout and that week’s Earnings, and not in the week before’s', async () => {
      const rider = await riderFixture();
      const { job } = await jobFixture(rider.riderId, 'delivered');
      // Monday 14 September 2026, 02:00 IST — which is Sunday 13 September 20:30 UTC.
      await h.prisma.deliveryJob.update({ where: { id: job.id }, data: { deliveredAt: new Date('2026-09-13T20:30:00.000Z') } });
      const finance = await adminWith(['finance']);
      const generate = (periodStart: string, periodEnd: string) =>
        h.api().post(`${API_PREFIX}/admin/rider-payouts/generate`).set(auth(finance)).send({ periodStart, periodEnd });

      // The panel names a week by two dates and sends them as UTC day bounds.
      const previousWeek = await generate('2026-09-07T00:00:00.000Z', '2026-09-13T23:59:59.999Z').expect(201);
      expect(previousWeek.body).toEqual({ items: [], skipped: [] });

      const thisWeek = await generate('2026-09-14T00:00:00.000Z', '2026-09-20T23:59:59.999Z').expect(201);
      expect(thisWeek.body.items).toHaveLength(1);
      expect(thisWeek.body.skipped).toEqual([]);
      // `jobFixture` pays ₹25 a job.
      expect(thisWeek.body.items[0]).toMatchObject({ riderId: rider.riderId, earnings: 25, periodStart: '2026-09-14', periodEnd: '2026-09-20' });

      const earnings = await h.api().get(`${API_PREFIX}/rider/earnings?from=2026-09-14&to=2026-09-20`).set(auth(rider.actor)).expect(200);
      expect(earnings.body.totals).toEqual({ jobCount: 1, totalEarnings: 25 });
    });
  });
  // ===================================================================
  // R4 round 3 — review fixes: SOS retries, location keeping, going online
  // ===================================================================

  describe('POST /rider/sos — a repeat press when the first press told nobody', () => {
    const press = (rider: { actor: Actor }) => h.api().post(`${API_PREFIX}/rider/sos`).set(auth(rider.actor)).send({ lat: 30.7, lng: 76.7 });
    const ageAlert = (id: string, seconds: number) =>
      h.prisma.riderSosEvent.update({ where: { id }, data: { createdAt: new Date(Date.now() - seconds * 1000) } });

    it('tells the admins on the repeat press when the first one reached nobody — the alert is not swallowed for ten minutes — and then holds the window again', async () => {
      const rider = await riderFixture({ fullName: 'Asha Verma' });

      // The first press: no admin holds the riders scope yet, so it reaches nobody (and logs that it did).
      const first = await press(rider).expect(201);
      expect(first.body.duplicate).toBe(false);
      expect(await h.prisma.notification.count({ where: { refType: 'riderSos' } })).toBe(0);

      // Somebody is given the section afterwards; thirty seconds on the rider, seeing nothing, presses again.
      const admin = await adminWith(['riders'], { phone: '+919876500099' });
      await ageAlert(first.body.id, 30);
      const second = await press(rider).expect(201);

      expect(second.body).toMatchObject({ id: first.body.id, duplicate: true });
      const told = await adminInboxFor(admin.userId, 'riderSos');
      expect(told).toHaveLength(1);
      expect(told[0]!.refId).toBe(first.body.id);
      expect(await h.prisma.riderSosEvent.count({ where: { riderId: rider.riderId } })).toBe(1);

      // Now that somebody has been told, a third press inside the window tells nobody again.
      await press(rider).expect(201);
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(await adminInboxFor(admin.userId, 'riderSos')).toHaveLength(1);
    });

    it('does not judge a repeat press inside fifteen seconds of the first — it may have landed between the row committing and the first press’s own send, and paging every admin twice is what the window is for', async () => {
      const rider = await riderFixture();
      const first = await press(rider).expect(201);
      const admin = await adminWith(['riders']);

      const second = await press(rider).expect(201);

      expect(second.body).toMatchObject({ id: first.body.id, duplicate: true });
      expect(await adminInboxFor(admin.userId, 'riderSos')).toHaveLength(0);
    });
  });

  describe('POST /rider/location — kept only for a rider who is approved, online and not asking to leave', () => {
    const ping = (extra: Record<string, unknown> = {}) => ({ lat: 30.7196, lng: 76.7601, accuracyM: 10, recordedAt: new Date().toISOString(), ...extra });
    const post = (rider: { actor: Actor }, pings: object[]) => h.api().post(`${API_PREFIX}/rider/location`).set(auth(rider.actor)).send({ pings });

    it('stores the pings of an approved, online rider and moves their last-known position (the control the refusals below are measured against)', async () => {
      const rider = await riderFixture({ online: true });

      const res = await post(rider, [ping()]).expect(200);

      expect(res.body).toEqual({ accepted: 1, total: 1 });
      expect(await h.prisma.riderLocationPing.count({ where: { riderId: rider.riderId } })).toBe(1);
      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).lastLat).toBe(30.7196);
    });

    it.each([
      ['a suspended rider (the phone’s background task is still posting)', { status: 'suspended' as RiderStatus, online: true }, {}],
      ['a rider who was never approved (applied)', { status: 'applied' as RiderStatus, online: true }, {}],
      ['a rider who is offline (“it stops when you go offline”)', { status: 'approved' as RiderStatus, online: false }, {}],
      ['a rider who asked to close their account, with a stale online flag', { status: 'approved' as RiderStatus, online: true }, { deletionRequestedAt: new Date() }],
    ])('drops the pings of %s: answered accepted 0, nothing stored, last-known position untouched', async (_name, fixture, extra) => {
      const rider = await riderFixture({ status: fixture.status, online: fixture.online });
      if (Object.keys(extra).length > 0) await h.prisma.rider.update({ where: { id: rider.riderId }, data: extra });

      const res = await post(rider, [ping(), ping()]).expect(200);

      expect(res.body).toEqual({ accepted: 0, total: 2 });
      expect(await h.prisma.riderLocationPing.count({ where: { riderId: rider.riderId } })).toBe(0);
      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect([row.lastLat, row.lastLng, row.lastLocationAt]).toEqual([null, null, null]);
    });

    it('honours a ping’s jobId only for the rider’s own job: somebody else’s, and one that does not exist, are stored as no job — and the batch is not lost to a 500', async () => {
      const rider = await riderFixture({ online: true });
      const other = await riderFixture({ online: true });
      const mine = await jobFixture(rider.riderId, 'picked_up');
      const theirs = await jobFixture(other.riderId, 'picked_up');

      const res = await post(rider, [
        ping({ jobId: theirs.job.id, lat: 30.71 }),
        ping({ jobId: 'no-such-job', lat: 30.72 }),
        ping({ jobId: mine.job.id, lat: 30.73 }),
      ]).expect(200);

      expect(res.body).toEqual({ accepted: 3, total: 3 });
      const rows = await h.prisma.riderLocationPing.findMany({ where: { riderId: rider.riderId }, orderBy: { lat: 'asc' } });
      expect(rows.map((r) => r.jobId)).toEqual([null, null, mine.job.id]);
      // The other rider's job trail carries nothing from this rider.
      expect(await h.prisma.riderLocationPing.count({ where: { jobId: theirs.job.id } })).toBe(0);
    });
  });

  describe('RiderDutyService.setDuty — going online is guarded on the row, not on a snapshot', () => {
    /** The service, with a rider lookup that hands back the row as it was BEFORE a concurrent change — the interleaving a real race produces. */
    function serviceReading(snapshot: unknown) {
      return new RiderDutyService(h.prisma as never, { resolveRider: async () => snapshot } as never);
    }
    const go = { online: true, lat: 30.7, lng: 76.7 };

    it('a deletion request that commits after the rider was read is not undone by going online', async () => {
      const rider = await riderFixture({ online: false });
      const stale = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId }, include: { documents: true } }); // approved, no request yet
      await h.prisma.rider.update({ where: { id: rider.riderId }, data: { deletionRequestedAt: new Date(), isOnline: false } });

      await expect(serviceReading(stale).setDuty({ userId: rider.userId, role: 'rider' } as never, go)).rejects.toMatchObject({ status: 409 });

      const row = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(row.isOnline).toBe(false);
      expect(row.onlineSince).toBeNull();
    });

    it('a suspension that commits after the rider was read is not undone by going online', async () => {
      const rider = await riderFixture({ online: false });
      const stale = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId }, include: { documents: true } });
      await h.prisma.rider.update({ where: { id: rider.riderId }, data: { status: 'suspended', isOnline: false } });

      await expect(serviceReading(stale).setDuty({ userId: rider.userId, role: 'rider' } as never, go)).rejects.toMatchObject({ status: 409 });

      expect((await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } })).isOnline).toBe(false);
    });

    it('an approved rider with nothing pending still goes online, and the route answers as before', async () => {
      const rider = await riderFixture({ online: false });

      const res = await h.api().post(`${API_PREFIX}/rider/duty`).set(auth(rider.actor)).send(go).expect(200);

      expect(res.body.isOnline).toBe(true);
    });
  });
});
