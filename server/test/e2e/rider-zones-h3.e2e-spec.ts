import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DispatchService } from '../../src/rider/dispatch.service';
import { cellCentre, neighbourCells, zoneCellFor } from '../../src/rider/h3';
import { Actor, API_PREFIX, Harness, auth, createActor, createCategory, createHarness, createKitchen, createProduct, errorOf, resetDatabase } from './harness';

const actorFromToken = (token: string): Actor => ({ userId: '', email: '', token });

/**
 * R7 (docs/RIDER-APP.md §3a) — zones as H3 hexagons, end to end against a real Postgres.
 *
 * The geometry is built from the grid itself, not from magic coordinates: cell `O` is the tile
 * at Sector 17 and `B1` is one of its six edge neighbours, so zone A (holding `O`) and zone B
 * (holding `B1`) genuinely share a border. Every point below is a fraction of the way along the
 * line between the two tile centres, and the setup asserts which tile each point falls in
 * before any behaviour is tested. The shared edge is the perpendicular bisector of the centres,
 * at 50%:
 *
 *   RIDER_IN   at -0.4  inside A, on the far side of A's centre from the border (~1.95 km from the kitchen)
 *   PICKUP     at +0.4  inside A, ~0.5 km short of the border
 *   RIDER_OUT  at +0.6  one cell OUTSIDE A (in B), ~0.49 km from the kitchen — the nearest rider by far
 *
 * (adjacent centres are ~2.44 km apart, so 0.2 of that is 0.49 km and 0.8 of it is 1.95 km).
 * Zone A's circle (3 km, centred on the kitchen) contains every one of those points; zone B's circle
 * is parked 8 km east and contains none of them. That is what makes "flag off == circles"
 * observable: the circle calls all three riders zone-A riders and so picks the NEAREST, while the
 * cells split the same neighbourhood in two and pick the one INSIDE zone A.
 */

const SECTOR_17 = { lat: 30.7418, lng: 76.7822 };
const O = zoneCellFor(SECTOR_17) as string;
const ring1 = neighbourCells(O, 1);
const B1 = ring1[0] as string;
const c0 = cellCentre(O);
const c1 = cellCentre(B1);
const along = (t: number) => ({ lat: c0.lat + t * (c1.lat - c0.lat), lng: c0.lng + t * (c1.lng - c0.lng) });
const PICKUP = along(0.4);
const RIDER_IN = along(-0.4);
const RIDER_OUT = along(0.6);
/** A tile three rings from `O` that nobody holds — outside a one-ring soft edge, inside a three-ring one. */
const FAR_TILE = neighbourCells(O, 3).find((c) => !neighbourCells(O, 2).includes(c)) as string;
const FAR_POINT = cellCentre(FAR_TILE);
/** ~9 km south-west: a kitchen in a tile no zone holds. */
const GAP_POINT = { lat: 30.6425, lng: 76.8173 }; // Zirakpur
const DROP = { lat: 30.7266, lng: 76.7554 };

const CELL_ID = /[0-9a-f]{15}/;

describe('zones as H3 hexagons (R7)', () => {
  let h: Harness;
  let dispatch: DispatchService;
  let config: ConfigService;
  let flag = false;
  let admin: Actor;

  beforeAll(async () => {
    h = await createHarness();
    dispatch = h.app.get(DispatchService);
    config = h.app.get(ConfigService);

    // The fixture is only meaningful if the points sit where the comment says.
    expect(zoneCellFor(PICKUP)).toBe(O);
    expect(zoneCellFor(RIDER_IN)).toBe(O);
    expect(zoneCellFor(RIDER_OUT)).toBe(B1);
    expect(ring1).toContain(B1);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await h.close();
  });

  beforeEach(async () => {
    flag = false;
    // `RIDER_ZONES_H3`, flipped per test. Re-installed every time because `afterEach` restores every spy
    // (the shadow-log tests replace `Logger.prototype.warn`), and `original` is captured before the spy.
    const original = config.get.bind(config) as (key: string, opts?: unknown) => unknown;
    jest.spyOn(config, 'get').mockImplementation(((key: string, opts?: unknown) =>
      key === 'rider.zonesH3' ? flag : original(key, opts)) as never);
    await resetDatabase(h);
    admin = await createActor(h, 'admin');
  });

  afterEach(() => jest.restoreAllMocks());

  // ------------------------------------------------------------------
  // fixtures
  // ------------------------------------------------------------------

  /**
   * Two zones sharing the border between `O` and `B1`. A's circle is 3 km around the kitchen and holds the whole
   * neighbourhood; B's circle is 8 km east (~0.085 deg of longitude) and holds none of it, so the circles call every
   * fixture point zone A while the cells hand the far side of the border to B.
   */
  async function twoZones() {
    const a = await h.prisma.deliveryZone.create({ data: { name: 'Zone A', city: 'Chandigarh', centerLat: PICKUP.lat, centerLng: PICKUP.lng, radiusKm: 3 } });
    const b = await h.prisma.deliveryZone.create({ data: { name: 'Zone B', city: 'Chandigarh', centerLat: PICKUP.lat, centerLng: PICKUP.lng + 0.085, radiusKm: 3 } });
    await h.prisma.deliveryZoneCell.create({ data: { zoneId: a.id, cell: O } });
    await h.prisma.deliveryZoneCell.create({ data: { zoneId: b.id, cell: B1 } });
    return { a, b };
  }

  /** An approved rider, straight to the database (onboarding has its own spec), then online at `point` through the real duty route. */
  async function onlineRider(point: { lat: number; lng: number }, homeZoneId?: string) {
    const consumer = await createActor(h, 'consumer');
    const enrol = await h.api().post(`${API_PREFIX}/rider-enrolment`).set(auth(consumer)).send({}).expect(200);
    const actor = actorFromToken(enrol.body.accessToken as string);
    const rider = await h.prisma.rider.findFirstOrThrow({ where: { userId: consumer.userId } });
    await h.prisma.rider.update({ where: { id: rider.id }, data: { status: 'approved', approvedAt: new Date(), homeZoneId: homeZoneId ?? null } });
    await h.api().post(`${API_PREFIX}/rider/duty`).set(auth(actor)).send({ online: true, lat: point.lat, lng: point.lng }).expect(200);
    return { actor, riderId: rider.id };
  }

  let orderSeq = 0;
  /** A kitchen at `point` with a live listing, and a placed order for it — the way `POST /admin/deliveries` needs one. */
  async function orderFrom(point: { lat: number; lng: number }, name = `Kitchen ${(orderSeq += 1)}`) {
    const { vendor } = await createKitchen(h, { lat: point.lat, lng: point.lng, name });
    const category = await createCategory(h);
    const product = await createProduct(h, vendor.id, category.id, { price: 500 });
    const buyer = await createActor(h, 'consumer');
    const address = await h.prisma.address.create({
      data: { userId: buyer.userId, label: 'Home', recipientName: 'Priya', phone: '9123456789', line1: 'H.No. 42', city: 'Chandigarh', state: 'Chandigarh', pincode: '160035', lat: DROP.lat, lng: DROP.lng },
    });
    const order = await h.prisma.order.create({
      data: {
        orderNumber: `HK-Z${orderSeq}-${Date.now()}`,
        userId: buyer.userId,
        status: 'placed',
        subtotal: 500,
        total: 500,
        paymentMethod: 'wallet',
        shippingAddressIds: [address.id],
        items: { create: [{ productId: product.id, name: product.name, quantity: 1, price: 500, addressId: address.id, sku: `sku-z${orderSeq}-${Date.now()}` }] },
      },
    });
    return { order, vendor };
  }

  async function dispatchJobFrom(point: { lat: number; lng: number }, name?: string) {
    const { order, vendor } = await orderFrom(point, name);
    const res = await h.api().post(`${API_PREFIX}/admin/deliveries`).set(auth(admin)).send({ orderId: order.id, vendorId: vendor.id }).expect(201);
    const job = await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: res.body[0].id as string } });
    return { job, vendor, order };
  }

  const offersFor = (jobId: string) => h.prisma.deliveryOffer.findMany({ where: { jobId }, orderBy: { offeredAt: 'asc' } });

  async function decline(actor: Actor, jobId: string) {
    const offer = await h.prisma.deliveryOffer.findFirstOrThrow({ where: { jobId, status: 'offered' } });
    await h.api().post(`${API_PREFIX}/rider/offers/${offer.id}/decline`).set(auth(actor)).expect(200);
  }

  const setRings = (rings: number) =>
    h.prisma.platformSetting.upsert({ where: { key: 'rider.spilloverRings' }, create: { key: 'rider.spilloverRings', value: String(rings) }, update: { value: String(rings) } });

  // ------------------------------------------------------------------
  // dispatch: the flag, in-zone first, the soft edge
  // ------------------------------------------------------------------

  describe('dispatch', () => {
    it('FLAG OFF == circles: the nearest rider wins even though a nearer rider is outside the zone’s cells, and the job’s zone is the circle’s', async () => {
      const { a } = await twoZones();
      const inside = await onlineRider(RIDER_IN);
      const outside = await onlineRider(RIDER_OUT);
      const { job } = await dispatchJobFrom(PICKUP);

      // The circles decide: zone A's 3 km circle is centred on O, so it is zone A by either geometry here.
      expect(job.zoneId).toBe(a.id);
      await dispatch.tick(new Date());

      const offers = await offersFor(job.id);
      expect(offers).toHaveLength(1);
      // 0.49 km beats 1.95 km: today's behaviour, byte for byte — cells exist and decide nothing.
      expect(offers[0]?.riderId).toBe(outside.riderId);
      expect(offers[0]?.riderId).not.toBe(inside.riderId);
    });

    it('FLAG ON: the rider INSIDE the zone is offered the job even though a nearer rider is one cell outside', async () => {
      flag = true;
      await twoZones();
      const inside = await onlineRider(RIDER_IN);
      const outside = await onlineRider(RIDER_OUT);
      const { job } = await dispatchJobFrom(PICKUP);

      await dispatch.tick(new Date());
      const offers = await offersFor(job.id);
      expect(offers).toHaveLength(1);
      expect(offers[0]?.riderId).toBe(inside.riderId);
      expect(offers[0]?.riderId).not.toBe(outside.riderId);
    });

    it('a rider one cell outside gets the offer ONLY when nobody inside is available — after the inside rider declines, the spillover rider is next', async () => {
      flag = true;
      await twoZones();
      const inside = await onlineRider(RIDER_IN);
      const outside = await onlineRider(RIDER_OUT);
      const { job } = await dispatchJobFrom(PICKUP);

      await dispatch.tick(new Date());
      await decline(inside.actor, job.id);
      await dispatch.tick(new Date());

      const offers = await offersFor(job.id);
      expect(offers.map((o) => o.riderId)).toEqual([inside.riderId, outside.riderId]);
      expect(offers[1]?.status).toBe('offered');
    });

    it('rings: 0 is the hard edge — with cells deciding, the rider one cell outside is never offered the job', async () => {
      flag = true;
      await setRings(0);
      await twoZones();
      const inside = await onlineRider(RIDER_IN);
      const outside = await onlineRider(RIDER_OUT);
      const { job } = await dispatchJobFrom(PICKUP);

      await dispatch.tick(new Date());
      await decline(inside.actor, job.id);
      await dispatch.tick(new Date());

      const offers = await offersFor(job.id);
      expect(offers.map((o) => o.riderId)).toEqual([inside.riderId]);
      expect(offers.map((o) => o.riderId)).not.toContain(outside.riderId);
      expect((await h.prisma.deliveryJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('unassigned');
    });

    it('a rider three tiles out is not eligible at one ring, and is at three — the reach is the setting', async () => {
      flag = true;
      await twoZones();
      // FAR_TILE is a ring-3 tile, so a one-ring soft edge cannot reach it.
      const far = await onlineRider(FAR_POINT);
      const { job } = await dispatchJobFrom(PICKUP);

      await dispatch.tick(new Date());
      expect(await offersFor(job.id)).toHaveLength(0);

      await setRings(3);
      await dispatch.tick(new Date());
      const offers = await offersFor(job.id);
      expect(offers.map((o) => o.riderId)).toEqual([far.riderId]);
    });

    it('BOTH eligibility tests (flag on): a rider whose HOME zone is the job’s zone is eligible from anywhere, and so is one standing in the zone’s cell with a different home', async () => {
      flag = true;
      await setRings(0); // no soft edge: only the two in-zone tests can make anyone eligible
      const { a, b } = await twoZones();
      const homeMatch = await onlineRider(FAR_POINT, a.id); // home = A, standing far outside every cell
      const liveCell = await onlineRider(RIDER_IN, b.id); // home = B, standing in A's cell
      const neither = await onlineRider(RIDER_OUT, b.id); // home = B, standing in B's cell
      const { job } = await dispatchJobFrom(PICKUP);

      // Two tests, two eligible riders; the third matches neither. Distance decides between the two:
      // RIDER_IN is ~1.95 km from the kitchen, FAR_POINT ~7 km.
      await dispatch.tick(new Date());
      const first = await offersFor(job.id);
      expect(first.map((o) => o.riderId)).toEqual([liveCell.riderId]);
      await decline(liveCell.actor, job.id);
      await dispatch.tick(new Date());
      const second = await offersFor(job.id);
      expect(second.map((o) => o.riderId)).toEqual([liveCell.riderId, homeMatch.riderId]);
      await decline(homeMatch.actor, job.id);
      await dispatch.tick(new Date());
      expect((await offersFor(job.id)).map((o) => o.riderId)).not.toContain(neither.riderId);
    });

    it('a pickup in a tile NO zone holds still dispatches to everybody (fail open) — and is listed on /coverage', async () => {
      flag = true;
      await twoZones();
      const rider = await onlineRider(FAR_POINT); // nowhere near any zone
      const { job, vendor } = await dispatchJobFrom(GAP_POINT, 'Zirakpur Sweets');

      expect(job.zoneId).toBeNull();
      expect(job.pickupCell).toBe(zoneCellFor(GAP_POINT));

      await dispatch.tick(new Date());
      expect((await offersFor(job.id)).map((o) => o.riderId)).toEqual([rider.riderId]);

      const coverage = await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
      expect(coverage.body.unzonedOpenJobs).toBe(1);
      expect(coverage.body.kitchensOutside).toEqual([{ vendorId: vendor.id, name: 'Zirakpur Sweets', location: 'Sector 34, Chandigarh' }]);
      expect(coverage.body.kitchensOutsideTotal).toBe(1);
    });

    it('a closed zone’s cells stop matching: a job made afterwards has no zone, and its riders are not held to the closed zone', async () => {
      flag = true;
      const { a } = await twoZones();
      await h.api().patch(`${API_PREFIX}/admin/riders/zones/${a.id}`).set(auth(admin)).send({ isActive: false }).expect(200);
      const { job } = await dispatchJobFrom(PICKUP);
      expect(job.zoneId).toBeNull(); // O's holder is closed, so the pickup is in a gap
      const rider = await onlineRider(FAR_POINT);
      await dispatch.tick(new Date());
      expect((await offersFor(job.id)).map((o) => o.riderId)).toEqual([rider.riderId]); // fail open
    });

    it('the job’s zone is decided by the flag at creation: cells when on, circles when off — and the cells are written either way', async () => {
      const { a } = await twoZones();
      // Zone A's circle (3 km around the kitchen) holds a neighbouring tile that no zone's cells hold: the point 70%
      // of the way to that tile's centre is inside it, <=1.7 km from O's centre and so <=2.7 km from the pickup.
      const near = neighbourCells(O, 1).find((c) => c !== B1) as string;
      const nc = cellCentre(near);
      const nearPoint = { lat: c0.lat + 0.7 * (nc.lat - c0.lat), lng: c0.lng + 0.7 * (nc.lng - c0.lng) };
      expect(zoneCellFor(nearPoint)).toBe(near);

      flag = false;
      const off = await dispatchJobFrom(nearPoint, 'Circle Kitchen');
      expect(off.job.zoneId).toBe(a.id); // the circle contains it
      expect(off.job.pickupCell).toBe(near);
      expect(off.job.dropCell).toBe(zoneCellFor(DROP));

      flag = true;
      const on = await dispatchJobFrom(nearPoint, 'Cell Kitchen');
      expect(on.job.zoneId).toBeNull(); // no zone holds that tile
      expect(on.job.pickupCell).toBe(near);
      expect(on.job.dropCell).toBe(zoneCellFor(DROP));
    });
  });

  // ------------------------------------------------------------------
  // shadow mode
  // ------------------------------------------------------------------

  describe('shadow mode (the log an operator reads before flipping the flag)', () => {
    const warnings = () => jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    it('logs ONE line when the circles and the cells disagree — job number and both zone NAMES, never a cell id — and not again on the next tick', async () => {
      const { a, b } = await twoZones();
      const warn = warnings();
      // The circle puts this kitchen in A (its centre is O's), but the pickup tile belongs to B.
      await h.prisma.deliveryZoneCell.deleteMany({ where: { zoneId: a.id } });
      await h.prisma.deliveryZoneCell.create({ data: { zoneId: b.id, cell: O } });
      const { job } = await dispatchJobFrom(PICKUP);

      await dispatch.tick(new Date());
      await dispatch.tick(new Date());

      const lines = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('shadow disagreement'));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(job.jobNumber);
      expect(lines[0]).toContain('circles say "Zone A"');
      expect(lines[0]).toContain('cells say "Zone B"');
      expect(lines[0]).not.toMatch(CELL_ID);
    });

    it('says "no zone" for a pickup the cells leave in a gap while the circle covers it', async () => {
      const { a } = await twoZones();
      const warn = warnings();
      await h.prisma.deliveryZoneCell.deleteMany({ where: { zoneId: a.id } });
      await dispatchJobFrom(PICKUP);
      await dispatch.tick(new Date());
      const lines = warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('shadow disagreement'));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('circles say "Zone A"');
      expect(lines[0]).toContain('cells say no zone');
    });

    it('is silent when both geometries agree', async () => {
      await twoZones();
      const warn = warnings();
      await dispatchJobFrom(PICKUP);
      await dispatch.tick(new Date());
      expect(warn.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('shadow disagreement'))).toEqual([]);
    });

    it('runs with the flag on as well (the comparison is not the flag’s to switch off)', async () => {
      flag = true;
      const { a } = await twoZones();
      const warn = warnings();
      await dispatchJobFrom(PICKUP);
      await h.prisma.deliveryZoneCell.deleteMany({ where: { zoneId: a.id } });
      await dispatch.tick(new Date());
      expect(warn.mock.calls.map((c) => String(c[0])).some((m) => m.includes('shadow disagreement') && m.includes('(cells are deciding)'))).toBe(true);
    });
  });

  // ------------------------------------------------------------------
  // the cell columns are always written
  // ------------------------------------------------------------------

  describe('cells are written with every fix, whichever geometry decides', () => {
    it('going online writes lastCell, and every accepted ping writes its res-9 bucket and refreshes lastCell', async () => {
      const rider = await onlineRider(RIDER_IN);
      const afterDuty = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(afterDuty.lastCell).toBe(O);

      await h
        .api()
        .post(`${API_PREFIX}/rider/location`)
        .set(auth(rider.actor))
        .send({ pings: [{ lat: RIDER_OUT.lat, lng: RIDER_OUT.lng, recordedAt: new Date(Date.now() + 2000).toISOString() }] })
        .expect(200);

      const moved = await h.prisma.rider.findUniqueOrThrow({ where: { id: rider.riderId } });
      expect(moved.lastCell).toBe(B1);
      const pings = await h.prisma.riderLocationPing.findMany({ where: { riderId: rider.riderId } });
      expect(pings).toHaveLength(1);
      expect(pings[0]?.cell).toMatch(/^[0-9a-f]{15}$/);
    });

    it('a job carries the pickup and drop tiles from creation, and a pre-R7 job (no cells) is still dispatchable from its coordinates', async () => {
      flag = true;
      await twoZones();
      const inside = await onlineRider(RIDER_IN);
      const { job } = await dispatchJobFrom(PICKUP);
      expect(job.pickupCell).toBe(O);
      expect(job.dropCell).toBe(zoneCellFor(DROP));

      // A row from before the migration: no cells, but a zone. The eligibility test computes the tile from the snapshotted coordinates.
      await h.prisma.deliveryJob.update({ where: { id: job.id }, data: { pickupCell: null, dropCell: null } });
      await dispatch.tick(new Date());
      expect((await offersFor(job.id)).map((o) => o.riderId)).toEqual([inside.riderId]);
    });
  });

  // ------------------------------------------------------------------
  // admin: zones, the grid, coverage, PUT cells
  // ------------------------------------------------------------------

  describe('admin: creating a zone derives its starter cells from the circle', () => {
    const body = { name: 'Central', city: 'Chandigarh', centerLat: c0.lat, centerLng: c0.lng, radiusKm: 6 };

    it('a new zone gets the res-7 cells whose centroid is inside its circle — about 20 for a 6 km circle — in the same request, and cellCount says so', async () => {
      const res = await h.api().post(`${API_PREFIX}/admin/riders/zones`).set(auth(admin)).send(body).expect(201);
      // Hand-derived: a centre on a tile's own centre with a 6 km circle holds that tile plus two rings = 19.
      expect(res.body.cellCount).toBeGreaterThanOrEqual(19);
      expect(res.body.cellCount).toBeLessThanOrEqual(37);
      expect(await h.prisma.deliveryZoneCell.count({ where: { zoneId: res.body.id as string } })).toBe(res.body.cellCount);
      expect(await h.prisma.deliveryZoneCell.findFirst({ where: { cell: O } })).not.toBeNull();

      const audit = await h.prisma.adminAuditLog.findFirstOrThrow({ where: { action: 'rider_zone.create' } });
      expect((audit.metadata as { starterCells: number }).starterCells).toBe(res.body.cellCount);
    });

    it('a second zone whose circle overlaps takes only the cells nobody holds — it never steals', async () => {
      const first = await h.api().post(`${API_PREFIX}/admin/riders/zones`).set(auth(admin)).send(body).expect(201);
      const second = await h
        .api()
        .post(`${API_PREFIX}/admin/riders/zones`)
        .set(auth(admin))
        .send({ ...body, name: 'Neighbour', centerLat: c1.lat, centerLng: c1.lng })
        .expect(201);

      expect(await h.prisma.deliveryZoneCell.count({ where: { zoneId: first.body.id as string } })).toBe(first.body.cellCount);
      const total = await h.prisma.deliveryZoneCell.count();
      expect(total).toBe(first.body.cellCount + second.body.cellCount);
      // One holder per cell is the unique constraint: no cell appears twice.
      const distinct = await h.prisma.deliveryZoneCell.findMany({ distinct: ['cell'] });
      expect(distinct).toHaveLength(total);
      expect(second.body.cellCount).toBeGreaterThan(0);
    });

    it('GET /admin/riders/zones lists every zone with its cellCount', async () => {
      const created = await h.api().post(`${API_PREFIX}/admin/riders/zones`).set(auth(admin)).send(body).expect(201);
      await h.prisma.deliveryZone.create({ data: { name: 'Empty', city: 'Mohali', centerLat: 30.7, centerLng: 76.7, radiusKm: 6 } });
      const list = await h.api().get(`${API_PREFIX}/admin/riders/zones`).set(auth(admin)).expect(200);
      const byName = Object.fromEntries((list.body as { name: string; cellCount: number }[]).map((z) => [z.name, z.cellCount]));
      expect(byName).toEqual({ Central: created.body.cellCount, Empty: 0 });
    });
  });

  describe('admin: PUT /zones/:id/cells — a full replacement', () => {
    const put = (id: string, cells: unknown, who: Actor = admin) => h.api().put(`${API_PREFIX}/admin/riders/zones/${id}/cells`).set(auth(who)).send({ cells });
    const heldBy = async (zoneId: string) => (await h.prisma.deliveryZoneCell.findMany({ where: { zoneId } })).map((c) => c.cell).sort();

    it('replaces the set: what is listed is added, what is not is removed, duplicates are ignored, and the audit row carries counts only', async () => {
      const { a } = await twoZones();
      const res = await put(a.id, [ring1[1], ring1[2], ring1[2]]).expect(200);
      expect(res.body.cellCount).toBe(2);
      expect(await heldBy(a.id)).toEqual([ring1[1] as string, ring1[2] as string].sort());

      const audit = await h.prisma.adminAuditLog.findFirstOrThrow({ where: { action: 'rider_zone.cells_set' } });
      expect(audit.metadata).toEqual({ before: 1, after: 2, added: 2, removed: 1 });
      expect(JSON.stringify(audit.metadata)).not.toMatch(CELL_ID);
    });

    it('an empty list empties the zone', async () => {
      const { a } = await twoZones();
      const res = await put(a.id, []).expect(200);
      expect(res.body.cellCount).toBe(0);
      expect(await heldBy(a.id)).toEqual([]);
    });

    it('a second zone claiming a held cell is a 409 naming the FIRST zone, and NOTHING changes — no partial write, no audit row', async () => {
      const { a, b } = await twoZones();
      const before = await heldBy(b.id);
      // Wants a free tile AND A's tile: the whole request is refused.
      const res = await put(b.id, [B1, ring1[3], O]).expect(409);
      expect(errorOf(res).message).toBe('Some of those cells already belong to "Zone A". Take them out of that zone first.');
      expect(errorOf(res).message).not.toMatch(CELL_ID);
      expect(await heldBy(b.id)).toEqual(before);
      expect(await heldBy(a.id)).toEqual([O]);
      expect(await h.prisma.adminAuditLog.count({ where: { action: 'rider_zone.cells_set' } })).toBe(0);
    });

    it('names every zone that holds a requested cell, alphabetically, in one sentence', async () => {
      const { a, b } = await twoZones();
      const c = await h.prisma.deliveryZone.create({ data: { name: 'Zone C', city: 'Chandigarh', centerLat: c0.lat, centerLng: c0.lng, radiusKm: 3 } });
      const res = await put(c.id, [O, B1]).expect(409);
      expect(errorOf(res).message).toBe('Some of those cells already belong to "Zone A" and "Zone B". Take them out of those zones first.');
      expect(await heldBy(c.id)).toEqual([]);
      expect(await heldBy(a.id)).toEqual([O]);
      expect(await heldBy(b.id)).toEqual([B1]);
    });

    it('a zone can re-submit its own cells (they are not "held by another")', async () => {
      const { a } = await twoZones();
      await put(a.id, [O]).expect(200);
      expect(await heldBy(a.id)).toEqual([O]);
    });

    it('two zones racing for one free cell: exactly one wins, the other gets the same 409, and the cell is held once', async () => {
      const { a, b } = await twoZones();
      const free = ring1[4] as string;
      const [ra, rb] = await Promise.all([put(a.id, [O, free]), put(b.id, [B1, free])]);
      const statuses = [ra.status, rb.status].sort();
      expect(statuses).toEqual([200, 409]);
      const loser = ra.status === 409 ? ra : rb;
      expect(errorOf(loser).message).toMatch(/^Some of those cells already belong to "Zone [AB]"\. Take them out of that zone first\.$/);
      expect(await h.prisma.deliveryZoneCell.count({ where: { cell: free } })).toBe(1);
    });

    it.each([
      ['a non-array', 'nope'],
      ['a number in the list', [123]],
      ['a string that is not a cell', ['banana']],
      ['a res-9 id', ['893d1469997ffff']],
      ['null', [null]],
    ])('%s is a 400 that echoes nothing, and nothing changes', async (_label, cells) => {
      const { a } = await twoZones();
      const res = await put(a.id, cells).expect(400);
      expect(JSON.stringify(res.body)).not.toContain('banana');
      expect(JSON.stringify(res.body)).not.toContain('893d1469997ffff');
      expect(await heldBy(a.id)).toEqual([O]);
    });

    it('a cell far from the zone is a 400 (a tile from Delhi does not belong to a Chandigarh zone)', async () => {
      const { a } = await twoZones();
      const delhi = zoneCellFor({ lat: 28.6139, lng: 77.209 }) as string;
      const res = await put(a.id, [O, delhi]).expect(400);
      expect(errorOf(res).message).toMatch(/too far/);
      expect(await heldBy(a.id)).toEqual([O]);
    });

    it('more than 250 cells is a 400', async () => {
      const { a } = await twoZones();
      const many = neighbourCells(O, 10).filter((c) => c !== B1); // 329 real tiles, none of them B's
      const res = await put(a.id, many.slice(0, 251)).expect(400);
      expect(errorOf(res).message).toBe('A zone can hold at most 250 cells.');
      await put(a.id, many.slice(0, 250)).expect(200);
      expect(await h.prisma.deliveryZoneCell.count({ where: { zoneId: a.id } })).toBe(250);
    });

    it('a zone that does not exist is a 404', async () => {
      const res = await put('no-such-zone', [O]).expect(404);
      expect(errorOf(res).message).toBe('Zone not found.');
    });

    it('closing a zone KEEPS its cells: they stop matching but stay taken, so nobody else can claim them by accident; reopening loses nothing', async () => {
      const { a, b } = await twoZones();
      await h.api().patch(`${API_PREFIX}/admin/riders/zones/${a.id}`).set(auth(admin)).send({ isActive: false }).expect(200);
      expect(await heldBy(a.id)).toEqual([O]);
      const res = await put(b.id, [B1, O]).expect(409);
      expect(errorOf(res).message).toBe('Some of those cells already belong to "Zone A". Take them out of that zone first.');

      const list = await h.api().get(`${API_PREFIX}/admin/riders/zones`).set(auth(admin)).expect(200);
      expect((list.body as { name: string; cellCount: number; isActive: boolean }[]).find((z) => z.name === 'Zone A')).toMatchObject({ cellCount: 1, isActive: false });

      await h.api().patch(`${API_PREFIX}/admin/riders/zones/${a.id}`).set(auth(admin)).send({ isActive: true }).expect(200);
      expect(await heldBy(a.id)).toEqual([O]);
    });

    it('deleting a zone’s row is not offered, but the cascade is real: removing a zone at the database removes its cells', async () => {
      const { a } = await twoZones();
      await h.prisma.deliveryZone.delete({ where: { id: a.id } });
      expect(await h.prisma.deliveryZoneCell.count({ where: { cell: O } })).toBe(0);
    });
  });

  describe('admin: GET /zones/grid and /zones/coverage', () => {
    it('the grid is every cell the editor can paint: the tricity box, with outlines, and who holds what — a stable order', async () => {
      const { a, b } = await twoZones();
      const first = await h.api().get(`${API_PREFIX}/admin/riders/zones/grid`).set(auth(admin)).expect(200);
      const cells = first.body.cells as { cell: string; center: { lat: number; lng: number }; boundary: { lat: number; lng: number }[]; zoneId: string | null }[];

      // About 150 tiles in the padded landmark box (see rider-h3.spec) plus whatever the zone circles add.
      expect(cells.length).toBeGreaterThan(130);
      for (const c of cells) {
        expect(c.cell).toMatch(/^[0-9a-f]{15}$/);
        expect(c.boundary).toHaveLength(6);
      }
      const byCell = new Map(cells.map((c) => [c.cell, c]));
      expect(byCell.get(O)?.zoneId).toBe(a.id);
      expect(byCell.get(B1)?.zoneId).toBe(b.id);
      expect(byCell.get(ring1[2] as string)?.zoneId).toBeNull();
      expect(cells.map((c) => c.cell)).toEqual([...cells.map((c) => c.cell)].sort());
      expect(new Set(cells.map((c) => c.cell)).size).toBe(cells.length);

      const second = await h.api().get(`${API_PREFIX}/admin/riders/zones/grid`).set(auth(admin)).expect(200);
      expect(second.body).toEqual(first.body);
    });

    it('a held cell outside the landmark box is still on the grid (a zone painted elsewhere is never invisible)', async () => {
      const { a } = await twoZones();
      const ambala = zoneCellFor({ lat: 30.378, lng: 76.776 }) as string; // ~40 km north of Chandigarh, outside the padded box
      await h.prisma.deliveryZoneCell.create({ data: { zoneId: a.id, cell: ambala } });
      const grid = await h.api().get(`${API_PREFIX}/admin/riders/zones/grid`).set(auth(admin)).expect(200);
      expect((grid.body.cells as { cell: string }[]).some((c) => c.cell === ambala)).toBe(true);
    });

    it('coverage counts active zones, cells held by ACTIVE zones only, and echoes the flag', async () => {
      const { a } = await twoZones();
      let cov = await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
      expect(cov.body).toMatchObject({ cellsDecide: false, activeZones: 2, cellsHeld: 2, kitchensOutside: [], kitchensOutsideTotal: 0, unzonedOpenJobs: 0 });

      flag = true;
      await h.api().patch(`${API_PREFIX}/admin/riders/zones/${a.id}`).set(auth(admin)).send({ isActive: false }).expect(200);
      cov = await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
      expect(cov.body).toMatchObject({ cellsDecide: true, activeZones: 1, cellsHeld: 1 });
    });

    it('a kitchen is "outside" only when its pickup tile is held by no ACTIVE zone — and only a kitchen with a publicly listed, available product counts', async () => {
      const { a } = await twoZones();
      const inside = await createKitchen(h, { name: 'Inside Kitchen', lat: PICKUP.lat, lng: PICKUP.lng });
      const gap = await createKitchen(h, { name: 'Gap Kitchen', lat: GAP_POINT.lat, lng: GAP_POINT.lng });
      const category = await createCategory(h);
      await createProduct(h, inside.vendor.id, category.id);
      await createProduct(h, gap.vendor.id, category.id);
      // Not a kitchen a buyer can buy from: pending, and paused.
      const hidden = await createKitchen(h, { name: 'Pending Kitchen', lat: GAP_POINT.lat, lng: GAP_POINT.lng });
      await createProduct(h, hidden.vendor.id, category.id, { moderationStatus: 'pending' });
      const paused = await createKitchen(h, { name: 'Paused Kitchen', lat: GAP_POINT.lat, lng: GAP_POINT.lng });
      const pausedProduct = await createProduct(h, paused.vendor.id, category.id);
      await h.prisma.product.update({ where: { id: pausedProduct.id }, data: { isAvailable: false } });

      let cov = await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
      expect(cov.body.kitchensOutside).toEqual([{ vendorId: gap.vendor.id, name: 'Gap Kitchen', location: 'Sector 34, Chandigarh' }]);
      expect(cov.body.kitchensOutsideTotal).toBe(1);

      // Closing zone A puts the inside kitchen outside every ACTIVE zone; the list is by name.
      await h.api().patch(`${API_PREFIX}/admin/riders/zones/${a.id}`).set(auth(admin)).send({ isActive: false }).expect(200);
      cov = await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
      expect((cov.body.kitchensOutside as { name: string }[]).map((k) => k.name)).toEqual(['Gap Kitchen', 'Inside Kitchen']);
      expect(cov.body.kitchensOutsideTotal).toBe(2);
    });

    it('lists at most 50 kitchens by name and counts the rest; carries no address, no coordinates and no cell', async () => {
      await twoZones();
      const category = await createCategory(h);
      for (let i = 0; i < 53; i += 1) {
        const k = await createKitchen(h, { name: `Kitchen ${String(i).padStart(2, '0')}`, lat: GAP_POINT.lat, lng: GAP_POINT.lng });
        await createProduct(h, k.vendor.id, category.id);
      }
      await h.prisma.vendorProfile.create({ data: { vendorId: (await h.prisma.vendor.findFirstOrThrow()).id, pickupAddressLine1: 'H.No. 7 Secret Lane', pickupPincode: '160034', pickupPhone: '9000000001' } });
      const cov = await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
      expect(cov.body.kitchensOutside).toHaveLength(50);
      expect(cov.body.kitchensOutsideTotal).toBe(53);
      expect((cov.body.kitchensOutside as { name: string }[])[0]?.name).toBe('Kitchen 00');
      const text = JSON.stringify(cov.body);
      expect(text).not.toContain('Secret Lane');
      expect(text).not.toMatch(CELL_ID);
      expect(text).not.toMatch(/"lat"|"lng"|"latitude"/);
      for (const kitchen of cov.body.kitchensOutside as Record<string, unknown>[]) {
        expect(Object.keys(kitchen).sort()).toEqual(['location', 'name', 'vendorId']);
      }
    });

    it('unzonedOpenJobs counts jobs with no zone that are still open, and stops counting them once they end', async () => {
      await twoZones();
      const { job } = await dispatchJobFrom(GAP_POINT, 'Gap Kitchen');
      expect(job.zoneId).toBeNull();
      let cov = await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
      expect(cov.body.unzonedOpenJobs).toBe(1);
      for (const status of ['delivered', 'failed', 'cancelled', 'returned'] as const) {
        await h.prisma.deliveryJob.update({ where: { id: job.id }, data: { status } });
        cov = await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
        expect(cov.body.unzonedOpenJobs).toBe(0);
      }
    });

    it('/grid and /coverage are their own routes, not read as a zone id', async () => {
      await h.api().get(`${API_PREFIX}/admin/riders/zones/grid`).set(auth(admin)).expect(200);
      await h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(admin)).expect(200);
    });
  });

  describe('admin: access', () => {
    it('every new route is admin + riders only: a shopper gets 403, a sub-admin without the riders section gets 403, one with it gets in', async () => {
      const { a } = await twoZones();
      const shopper = await createActor(h, 'consumer');
      const catalogOnly = await createActor(h, 'admin');
      await h.prisma.user.update({ where: { id: catalogOnly.userId }, data: { adminScopes: ['catalog'] } });
      const ridersOnly = await createActor(h, 'admin');
      await h.prisma.user.update({ where: { id: ridersOnly.userId }, data: { adminScopes: ['riders'] } });

      const calls = [
        (who: Actor) => h.api().get(`${API_PREFIX}/admin/riders/zones/grid`).set(auth(who)),
        (who: Actor) => h.api().get(`${API_PREFIX}/admin/riders/zones/coverage`).set(auth(who)),
        (who: Actor) => h.api().put(`${API_PREFIX}/admin/riders/zones/${a.id}/cells`).set(auth(who)).send({ cells: [O] }),
      ];
      for (const call of calls) {
        await call(shopper).expect(403);
        await call(catalogOnly).expect(403);
        await call(ridersOnly).expect(200);
      }
      await h.api().get(`${API_PREFIX}/admin/riders/zones/grid`).expect(401);
    });
  });
});
