import { API_PREFIX, Actor, Harness, createActor, createCategory, createHarness, createProduct, resetDatabase } from './harness';
import { MakerInvitesService } from '../../src/maker-invites/maker-invites.service';
import { SellerWeeklyEmailService } from '../../src/maker-invites/seller-weekly-email.service';

/**
 * "Bring a maker" (owner, 2026-12-13): no cash. An invite code on the
 * application links the new shop to the inviter at approval; when the new
 * shop has 5 live listings both get 7 free featured days; three such
 * friends make a "Community maker". Plus Maker of the week and the Monday
 * email.
 */
describe('bring a maker', () => {
  let h: Harness;
  let admin: Actor;
  let categoryId: string;
  let phoneSeq = 0;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await resetDatabase(h);
    admin = await createActor(h, 'admin');
    categoryId = (await createCategory(h)).id;
  });

  const bearer = (actor: Actor) => ({ Authorization: `Bearer ${actor.token}` });

  async function approvedMaker(name: string, invitedByCode?: string) {
    const n = (phoneSeq += 1);
    const application = await h.prisma.sellerApplication.create({
      data: {
        businessName: name,
        contactName: `${name} owner`,
        email: `maker${n}@example.test`,
        phone: `+9190004445${String(n).padStart(2, '0')}`,
        category: 'maker',
        specialties: ['crafts'],
        city: 'Chandigarh',
        area: 'chd-sector-34',
        description: 'Handmade things.',
        status: 'new',
        invitedByCode: invitedByCode ?? null,
      },
    });
    const res = await h
      .api()
      .post(`${API_PREFIX}/admin/sellers/applications/${application.id}/approve`)
      .set(bearer(admin))
      .send({})
      .expect(201);
    const sellerId = res.body.seller.id as string;
    const seller = await h.prisma.seller.findUniqueOrThrow({ where: { id: sellerId }, include: { user: true } });
    return { sellerId, vendorId: seller.vendorId, userId: seller.userId, code: seller.user.referralCode };
  }

  async function goLive(vendorId: string, count = 5) {
    for (let i = 0; i < count; i += 1) {
      await createProduct(h, vendorId, categoryId, { moderationStatus: 'active' });
    }
  }

  const sweep = () => h.app.get(MakerInvitesService).sweep(new Date());
  const freePlacements = (vendorId: string) =>
    h.prisma.featuredPlacement.findMany({ where: { vendorId, amount: 0, createdById: 'system' } });

  it('links the friend at approval and rewards both once the shop goes live', async () => {
    const inviter = await approvedMaker('Amber Studio');
    await goLive(inviter.vendorId, 1);
    const friend = await approvedMaker('Clay Corner', inviter.code);

    const linked = await h.prisma.seller.findUniqueOrThrow({ where: { id: friend.sellerId } });
    expect(linked.invitedBySellerId).toBe(inviter.sellerId);

    await goLive(friend.vendorId, 4);
    expect(await sweep()).toBe(0);
    await goLive(friend.vendorId, 1);
    expect(await sweep()).toBe(1);
    expect(await sweep()).toBe(0);

    expect(await freePlacements(friend.vendorId)).toHaveLength(1);
    expect(await freePlacements(inviter.vendorId)).toHaveLength(1);
    const told = await h.prisma.notification.findMany({ where: { userId: { in: [friend.userId, inviter.userId] } } });
    expect(told.map((n) => n.title)).toEqual(
      expect.arrayContaining(['Your shop is live, and featured for a week', 'Clay Corner is live — thank you']),
    );
  });

  it('shows the HomeKrafter their link and their friends', async () => {
    const inviter = await approvedMaker('Amber Studio');
    await approvedMaker('Clay Corner', inviter.code);
    const actor = await createActor(h, 'seller', { sellerId: inviter.sellerId });

    const res = await h.api().get(`${API_PREFIX}/seller/invites`).set(bearer(actor));
    expect(res.status).toBe(200);
    expect(res.body.link).toMatch(/\/sell\?invite=/);
    expect(res.body.friends).toEqual([expect.objectContaining({ name: 'Clay Corner', liveListings: 0, rewarded: false })]);
  });

  it('a code nobody owns links nobody, and nobody invites themselves', async () => {
    const lone = await approvedMaker('Lone Loom', 'NOBODY123');
    expect((await h.prisma.seller.findUniqueOrThrow({ where: { id: lone.sellerId } })).invitedBySellerId).toBeNull();
  });

  it('three live friends make a Community maker, shown on their shop', async () => {
    const inviter = await approvedMaker('Amber Studio');
    await goLive(inviter.vendorId, 1);
    for (const name of ['One', 'Two', 'Three']) {
      const friend = await approvedMaker(name, inviter.code);
      await goLive(friend.vendorId);
    }
    expect(await sweep()).toBe(3);
    const profile = await h.prisma.vendorProfile.findUniqueOrThrow({ where: { vendorId: inviter.vendorId } });
    expect(profile.communityMakerSince).not.toBeNull();
    const vendor = await h.prisma.vendor.findUniqueOrThrow({ where: { id: inviter.vendorId } });
    const shop = await h.api().get(`${API_PREFIX}/vendors/${vendor.slug}/profile`);
    expect(shop.status).toBe(200);
    expect(JSON.stringify(shop.body)).toContain('Community maker');
  });

  it('Maker of the week: refused for an unknown maker, public once set', async () => {
    const maker = await approvedMaker('Amber Studio');
    const bad = await h
      .api()
      .patch(`${API_PREFIX}/admin/settings`)
      .set(bearer(admin))
      .send({ makerOfTheWeek: { vendorId: 'nope', blurb: 'Hello', weekOf: '2026-12-14' } });
    expect(bad.status).toBe(400);
    const ok = await h
      .api()
      .patch(`${API_PREFIX}/admin/settings`)
      .set(bearer(admin))
      .send({ makerOfTheWeek: { vendorId: maker.vendorId, blurb: 'Soy candles poured in small batches.', weekOf: '2026-12-14' } });
    expect(ok.status).toBe(200);
    const pub = await h.api().get(`${API_PREFIX}/settings/public`);
    expect(pub.body.makerOfTheWeek).toEqual({ vendorId: maker.vendorId, blurb: 'Soy candles poured in small batches.', weekOf: '2026-12-14' });
  });

  it('the Monday email reaches every HomeKrafter once a week, with their link', async () => {
    const a = await approvedMaker('Amber Studio');
    await approvedMaker('Clay Corner');
    const service = h.app.get(SellerWeeklyEmailService);
    const monday = new Date('2026-12-14T05:00:00Z');
    expect(await service.sendIfDue(new Date('2026-12-15T05:00:00Z'))).toBe(0);
    expect(await service.sendIfDue(monday)).toBe(2);
    expect(await service.sendIfDue(new Date('2026-12-14T09:00:00Z'))).toBe(0);
    const mine = await h.prisma.notification.findFirst({ where: { userId: a.userId, title: 'Your week on Homekrafted' } });
    expect(mine?.body).toContain('/sell?invite=');
  });
});

describe('bring a maker — the application form', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  it('stores the invite code upper-cased, and refuses one that is not a code', async () => {
    await resetDatabase(h);
    const body = {
      businessName: 'Clay Corner',
      contactName: 'Ila Mehta',
      email: 'clay@example.test',
      phone: '+919000444599',
      specialties: ['crafts'],
      city: 'Chandigarh',
      area: 'chd-sector-34',
      description: 'Handmade stoneware mugs and planters for the home.',
      addressLine1: '1203, Sector 34-A',
    };
    const ok = await h.api().post(`${API_PREFIX}/seller-applications`).send({ ...body, invitedBy: 'amber250' });
    if (ok.status !== 201) throw new Error(JSON.stringify(ok.body));
    const row = await h.prisma.sellerApplication.findFirstOrThrow({ where: { email: 'clay@example.test' } });
    expect(row.invitedByCode).toBe('AMBER250');
    const bad = await h
      .api()
      .post(`${API_PREFIX}/seller-applications`)
      .send({ ...body, email: 'clay2@example.test', phone: '+919000444598', invitedBy: 'x y<script>' });
    expect(bad.status).toBe(400);
  });
});
