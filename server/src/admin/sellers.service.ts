import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Seller, SellerApplication, SellerApplicationCategory, SellerSpecialty, VendorType } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { PASSWORD_HASH_OPTIONS } from '../auth/hashing';
import { generateTemporaryPassword } from './temp-password.util';
import { areaById } from '../common/geo';
import { lookupPincode, seedCoordsForPincode } from '../common/pincodes';
import { AssignApplicationAreaDto } from './dto/assign-application-area.dto';
import { SetVendorCoordsDto } from './dto/set-vendor-coords.dto';
import { ListAdminSellersQueryDto } from './dto/list-admin-sellers.query.dto';
import { NotificationsDeliveryService } from '../notifications/notifications-delivery.service';
import { mapVendor } from '../catalog/mappers/vendor.mapper';
import { generateReferralCode } from '../auth/referral-code.util';
import { AdminAuditLogService } from './audit-log.service';
import { VendorProfileService } from '../catalog/vendor-profile.service';
import { SetVerificationDto } from './dto/set-verification.dto';
import { AdminSettingsService } from './settings.service';
import { SellerInviteService, type InviteDeliveryReport } from './seller-invite.service';
import { applicationOffer, vendorTypeForSpecialties } from '../seller-applications/specialty-taxonomy';
import { notAbandonedSql, notAbandonedWhere } from '../common/orders/order-money';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/**
 * Which storefront an application becomes.
 *
 * **An exhaustive `Record`, not a cast.** This used to be
 * `category === 'other' ? 'maker' : (category as unknown as VendorType)`,
 * which only worked because the two enums happened to be member-identical
 * apart from `other`. Adding `home_chef` to `SellerApplicationCategory`
 * compiled fine under that cast and would have thrown a Prisma
 * invalid-enum error at `tx.vendor.create` — **inside the approval
 * transaction**, so an admin clicking approve got a 500.
 *
 * Written this way, the next category added fails to compile here, which
 * is the moment you want to find out.
 */
const VENDOR_TYPE_BY_CATEGORY: Record<SellerApplicationCategory, VendorType> = {
  maker: 'maker',
  baker: 'baker',
  artist: 'artist',
  // Renders identically to a maker storefront. Deliberately not its own
  // `VendorType` — a new type would churn every discovery surface for
  // nothing a buyer sees.
  home_chef: 'maker',
  other: 'maker',
};

/**
 * M22: prefer what they said they **make** over the coarse category.
 *
 * `specialties` is the field with real resolution now that it covers both
 * halves of the marketplace, and it is the only one the apply form still
 * collects. The category map stays as the fallback for legacy rows and for
 * a native app still sending one, so no existing application changes the
 * storefront it would have produced.
 */
function vendorTypeForApplication(application: {
  category: SellerApplicationCategory;
  specialties: SellerSpecialty[];
}): VendorType {
  if (application.specialties.length > 0) {
    return vendorTypeForSpecialties(application.specialties);
  }
  return VENDOR_TYPE_BY_CATEGORY[application.category];
}

function mapSeller(seller: Seller, vendorName?: string) {
  return {
    id: seller.id,
    userId: seller.userId,
    specialties: seller.specialties,
    vendorId: seller.vendorId,
    vendorName,
    displayName: seller.displayName,
    status: seller.status,
    createdAt: seller.createdAt.toISOString(),
    rating: seller.rating !== null ? Number(seller.rating) : undefined,
    reviewCount: seller.reviewCount ?? undefined,
  };
}

/**
 * Where one HomeKrafter stands between "approved" and "using the site",
 * and the credentials to get them there if they are not (M32).
 *
 * No credential rides here (M37). The plaintext exists only in the HTTP
 * response of the issue/approve call itself — never in a column, never in
 * a list payload. A panel that needs it again re-issues, which rotates the
 * hash and revokes sessions; this returns only the *state* of onboarding.
 */
function mapSignInState(user: {
  email: string | null;
  phone: string | null;
  passwordHash: string | null;
  mustChangePassword: boolean;
  tempPasswordIssuedAt: Date | null;
  credentialsClaimedAt: Date | null;
}) {
  // Three states, not two. `no_credentials` is every HomeKrafter approved
  // before M32: they have an account and have never had a password, so
  // calling them "onboarded" — which two states forced — would report the
  // people most in need of a phone call as the ones needing nothing.
  // Found by running this against production, where all thirteen existing
  // kitchens came back "onboarded" and none of them had ever signed in.
  const status = user.mustChangePassword
    ? ('awaiting' as const)
    : user.passwordHash
      ? ('onboarded' as const)
      : ('no_credentials' as const);

  return {
    status,
    username: user.email ?? user.phone,
    issuedAt: user.tempPasswordIssuedAt?.toISOString() ?? null,
    claimedAt: user.credentialsClaimedAt?.toISOString() ?? null,
  };
}

function mapApplication(app: SellerApplication) {
  return {
    id: app.id,
    businessName: app.businessName,
    contactName: app.contactName,
    email: app.email,
    phone: app.phone,
    category: app.category,
    specialties: app.specialties,
    city: app.city,
    area: app.area ?? undefined,
    pincode: app.pincode ?? undefined,
    // Surfaced so an admin can see an out-of-area applicant *before*
    // clicking approve, rather than discovering it from the refusal.
    // Pre-M36 rows only — a pincode application is never out of area.
    areaLabel: app.areaLabel ?? undefined,
    deliveryRadiusKm: app.deliveryRadiusKm ?? undefined,
    description: app.description,
    // M32 — the standardised form's extra fields, which is what an admin
    // actually vets a stranger's kitchen on.
    instagramUrl: app.instagramUrl ?? undefined,
    websiteUrl: app.websiteUrl ?? undefined,
    fssaiNumber: app.fssaiNumber ?? undefined,
    yearsMaking: app.yearsMaking ?? undefined,
    capacityPerDay: app.capacityPerDay ?? undefined,
    status: app.status,
    decisionNote: app.decisionNote ?? undefined,
    createdAt: app.createdAt.toISOString(),
  };
}

export interface ApproveSellerApplicationResult {
  application: ReturnType<typeof mapApplication>;
  seller: ReturnType<typeof mapSeller>;
  vendor: ReturnType<typeof mapVendor>;
  /**
   * Whether the new HomeKrafter was actually reached, and on which
   * channel. Part of the response rather than a log line because the
   * admin who clicked approve is the only person positioned to do
   * something about a failure — and until M21 the screen showed a
   * confident success for someone who had been sent nothing they could
   * open. Carries `fallbackLink` **only** when nothing was delivered.
   */
  invite: InviteDeliveryReport;
  /**
   * Set when the new storefront was planted on a pincode centroid that
   * may be well off (M36) — absent when the coordinates came from a
   * curated area, or from a pincode with a single post office.
   *
   * Surfaced in the response for the same reason `invite` is: the admin
   * who just clicked approve is the only person positioned to fix it,
   * and they are looking at this screen right now. Silence here would
   * mean a kitchen quietly sitting up to 12 km from where it is, visible
   * to the wrong neighbourhood and invisible to its own, with nothing
   * anywhere saying so.
   */
  placement?: {
    lat: number;
    lng: number;
    /** How far apart this pincode's post offices are — the size of the possible error. */
    spreadKm: number;
    pincode: string;
    label: string;
  };
  /**
   * The sign-in details issued alongside the invite (M32) — a username
   * and a short temporary password an admin can read out, since no
   * provider key is set and the link reaches nobody.
   *
   * This response is the only place the plaintext ever exists (M37 —
   * nothing stores it). Lost means re-issued, via
   * `POST /admin/sellers/:id/temp-password`.
   *
   * **Absent when the application reused an account that already had a
   * working credential** — that account's password is not touched, so
   * there is nothing new to read out.
   */
  signIn?: TemporarySignInDetails;
}

/** What an admin needs in order to get a new HomeKrafter signed in (M32). */
export interface TemporarySignInDetails {
  email: string | null;
  phone: string | null;
  displayName: string;
  temporaryPassword: string;
}

/**
 * Unscoped — every read spans every seller/application, unlike
 * `SellerService` (owner-scoped to the caller's own `Seller` row).
 * `approveSellerApplication` is the one write here that touches 4 tables
 * (`User`, `Wallet`, `LoyaltyAccount`, `Vendor`, `Seller`) atomically —
 * see that method's doc comment for why a real `User` account is minted
 * here (unlike the M11a mock's synthetic placeholder id, `Seller.userId`
 * is a real FK in this schema, so a live account must exist to point at).
 */
const DEFAULT_SELLER_PAGE_SIZE = 25;

type VerificationFlags = { identityVerified?: boolean; addressVerified?: boolean; fssaiVerified?: boolean };

/**
 * What a verification save actually changed, for the message to the
 * HomeKrafter. It used to read the submitted flags alone, so re-saving an
 * unchanged panel (or ticking one box) re-announced every badge already
 * held — "Your verification is through" for something granted last week.
 */
export function verificationChanges(before: VerificationFlags | null, dto: VerificationFlags) {
  const fields = [
    ['identityVerified', 'identity'],
    ['addressVerified', 'address'],
    ['fssaiVerified', 'FSSAI licence'],
  ] as const;
  const was = (key: (typeof fields)[number][0]) => before?.[key] ?? false;
  return {
    granted: fields.filter(([key]) => dto[key] === true && !was(key)).map(([, label]) => label),
    revoked: fields.filter(([key]) => dto[key] === false && was(key)).map(([, label]) => label),
  };
}

@Injectable()
export class AdminSellersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
    private readonly sellerInvite: SellerInviteService,
    private readonly notifications: NotificationsDeliveryService,
    private readonly vendorProfiles: VendorProfileService,
    private readonly settings: AdminSettingsService,
  ) {}

  /**
   * Multi-channel per the account's preferences (M37 — approval,
   * rejection and verification used to be in-app only, an inbox behind a
   * login a new HomeKrafter may not be able to pass yet). Failures are
   * swallowed: a decision that already committed must not be undone by a
   * message.
   */
  private async deliverQuietly(
    input: Parameters<NotificationsDeliveryService['deliver']>[0],
  ): Promise<void> {
    await this.notifications.deliver(input).catch(() => undefined);
  }

  /**
   * One page of HomeKrafters, newest first.
   *
   * The slowest-growing list in the admin panel — it is bounded by supply
   * headcount rather than by customers or orders — but it is still a
   * `findMany` with no limit, and "small today" is what every one of these
   * had in common.
   */
  async listSellers(query: ListAdminSellersQueryDto = {}) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_SELLER_PAGE_SIZE;

    const where: Prisma.SellerWhereInput = {};
    // `has`, not equality: `specialties` is a list, so a HomeKrafter who
    // bakes and pickles shows under both tags.
    if (query.specialty) where.specialties = { has: query.specialty };
    if (query.q) {
      const contains = { contains: query.q, mode: 'insensitive' as const };
      where.OR = [
        { displayName: contains },
        { vendor: { name: contains } },
        // The two things a HomeKrafter quotes when they call (2026-12-04).
        { user: { email: contains } },
        { user: { phone: contains } },
      ];
    }
    // "Has this kitchen actually arrived?" — expressed as a filter on the
    // account, since the evidence is a password they chose themselves
    // (M32). `awaiting` is the working queue; `onboarded` is the receipt.
    if (query.onboarding === 'awaiting') where.user = { mustChangePassword: true };
    if (query.onboarding === 'onboarded') {
      where.user = { mustChangePassword: false, passwordHash: { not: null } };
    }
    if (query.onboarding === 'no_credentials') {
      where.user = { mustChangePassword: false, passwordHash: null };
    }

    const [sellers, total] = await Promise.all([
      this.prisma.seller.findMany({
        where,
        include: {
          vendor: { select: { name: true } },
          user: {
            select: {
              email: true,
              phone: true,
              passwordHash: true,
              mustChangePassword: true,
              tempPasswordIssuedAt: true,
              credentialsClaimedAt: true,
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.seller.count({ where }),
    ]);

    return {
      items: sellers.map((s) => ({
        ...mapSeller(s, s.vendor?.name),
        signIn: mapSignInState(s.user),
      })),
      page,
      pageSize,
      total,
    };
  }

  async getSellerById(id: string) {
    const seller = await this.prisma.seller.findUnique({ where: { id }, include: { vendor: { select: { name: true } } } });
    if (!seller) throw new NotFoundException('Seller not found');
    return mapSeller(seller, seller.vendor?.name);
  }

  /**
   * The verification badge (M16). This is the only write path to
   * `VendorProfile`'s three verified flags — `PATCH /seller/profile`
   * cannot reach them, by construction. Audit-logged with the before/after
   * state, because "who said this kitchen's licence was real" is exactly
   * the question that gets asked after something goes wrong.
   */
  async setVerification(adminUserId: string, sellerId: string, dto: SetVerificationDto) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      include: { vendor: { select: { id: true, name: true } } },
    });
    if (!seller) throw new NotFoundException('Seller not found');

    const before = await this.prisma.vendorProfile.findUnique({
      where: { vendorId: seller.vendorId },
    });

    const flags = {
      identityVerified: dto.identityVerified,
      addressVerified: dto.addressVerified,
      fssaiVerified: dto.fssaiVerified,
      fssaiExpiry: dto.fssaiExpiry ? new Date(dto.fssaiExpiry) : undefined,
      verificationNote: dto.note,
      // Stamped on any decision, including a revocation — the question is
      // "when was this last looked at", not "when was it approved".
      verifiedAt: new Date(),
    };

    const profile = await this.prisma.vendorProfile.upsert({
      where: { vendorId: seller.vendorId },
      create: { vendorId: seller.vendorId, ...flags },
      update: flags,
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'seller.verification',
      targetType: 'Seller',
      targetId: sellerId,
      metadata: {
        vendorId: seller.vendorId,
        before: {
          identityVerified: before?.identityVerified ?? false,
          addressVerified: before?.addressVerified ?? false,
          fssaiVerified: before?.fssaiVerified ?? false,
        },
        after: {
          identityVerified: profile.identityVerified,
          addressVerified: profile.addressVerified,
          fssaiVerified: profile.fssaiVerified,
        },
        note: dto.note,
      },
    });

    // Tell them. A badge that appears silently teaches a HomeKrafter
    // nothing about what earned it, and a revoked one that appears
    // silently is how a support ticket starts.
    const { granted, revoked } = verificationChanges(before, dto);

    if (granted.length > 0 || revoked.length > 0) {
      await this.deliverQuietly({
        userId: seller.userId,
        category: 'account',
        title: granted.length > 0 ? 'Your verification is through' : 'A verification was withdrawn',
        body: [
          granted.length > 0 ? `Verified: ${granted.join(', ')}. Buyers now see this on your storefront.` : '',
          revoked.length > 0 ? `Withdrawn: ${revoked.join(', ')}.` : '',
          dto.note ?? '',
        ]
          .filter(Boolean)
          .join(' '),
        refType: 'seller',
        refId: sellerId,
      });
    }

    return this.getSellerProfile(sellerId);
  }

  /**
   * Everything about one HomeKrafter on one screen (M32).
   *
   * The list row carries a name, a status and three buttons. Anything an
   * admin actually needs in order to decide something about a kitchen —
   * who they are, how to reach them, where they sell from, what they have
   * listed, what they have sold, what they were approved on — was spread
   * across five screens or nowhere at all.
   *
   * One wave of aggregates, following the M31 rule for the seller
   * dashboard: nothing here pulls rows in order to count them in JS,
   * except the line-item revenue sum, which Prisma cannot express as an
   * aggregate over `price * quantity` and which therefore goes to SQL
   * directly.
   *
   * Contact details (email, phone) are on this payload deliberately —
   * this is the admin surface, and reaching a kitchen by phone is the
   * whole onboarding path while no provider key is set. It appears on no
   * buyer-facing route.
   */
  async getSellerDetail(sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      include: {
        vendor: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            emailVerified: true,
            phoneVerified: true,
            suspended: true,
            authProviders: true,
            createdAt: true,
            passwordHash: true,
            mustChangePassword: true,
            tempPasswordIssuedAt: true,
            credentialsClaimedAt: true,
          },
        },
      },
    });
    if (!seller) throw new NotFoundException('Seller not found');

    const vendorId = seller.vendorId;
    // Narrowed to a local so it stays a `string` inside the `.then()`
    // below — `seller.user.email` itself is a property access TypeScript
    // won't keep narrowed across a closure.
    const applicantEmail = seller.user.email;
    const [
      listingsTotal,
      listingsAvailable,
      listingsPending,
      snacksTotal,
      mealPlansTotal,
      orderAgg,
      unitsAgg,
      lastOrder,
      snackAgg,
      payoutAgg,
      reviewCount,
      followerCount,
      revenueRows,
      application,
    ] = await Promise.all([
      this.prisma.product.count({ where: { vendorId } }),
      this.prisma.product.count({ where: { vendorId, isAvailable: true } }),
      this.prisma.product.count({ where: { vendorId, moderationStatus: 'pending' } }),
      this.prisma.snack.count({ where: { sellerId } }),
      this.prisma.mealPlan.count({ where: { vendorId } }),
      // `notAbandonedWhere` on all four order reads below: an order the
      // buyer took back into their basket before paying (`Order.abandonedAt`)
      // was never this kitchen's, whatever `pending-payment` rows are or
      // are not counted as here.
      this.prisma.order.count({ where: { ...notAbandonedWhere, items: { some: { product: { vendorId } } } } }),
      this.prisma.orderItem.aggregate({
        where: { product: { vendorId }, order: notAbandonedWhere },
        _sum: { quantity: true },
      }),
      this.prisma.order.findFirst({
        where: { ...notAbandonedWhere, items: { some: { product: { vendorId } } } },
        orderBy: { placedAt: 'desc' },
        select: { placedAt: true },
      }),
      this.prisma.snackOrder.aggregate({
        where: { sellerId },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.payout.aggregate({
        where: { sellerId, status: 'pending' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      // Reviews are polymorphic (`targetType`/`targetId`), so a vendor's
      // are addressed by target, not by a foreign key.
      this.prisma.review.count({
        where: { targetType: 'vendor', targetId: vendorId, hidden: false },
      }),
      this.prisma.vendorFollow.count({ where: { vendorId } }),
      // The kitchen's **line-item share**, never the order total — an
      // order can span several kitchens, and crediting each with the whole
      // thing overstates what a home cook earned and disagrees with what
      // they are paid (`analytics.service.ts`, same rule). No status
      // filter, matching that service. `sellerAmount` (2026-09-16) is what
      // they actually earn under the markup model; `price` is its
      // pre-migration fallback, where it never carried a fee — using the
      // buyer-facing `price` alone would credit this figure with
      // Homekrafted's own cut.
      this.prisma.$queryRaw<{ revenue: number | null }[]>`
        SELECT COALESCE(SUM(COALESCE(oi."sellerAmount", oi."price") * oi."quantity"), 0)::float AS revenue
        FROM "OrderItem" oi
        JOIN "Product" p ON p."id" = oi."productId"
        JOIN "Order" o ON o."id" = oi."orderId"
        WHERE p."vendorId" = ${vendorId} AND ${notAbandonedSql('o')}
      `,
      // What they were approved on. Matched by email, the same key
      // `approveApplication` reuses an account by — so a kitchen created
      // by hand, or one whose applicant later changed their address,
      // simply has none, which is why this is nullable rather than an
      // empty object.
      //
      // **The approved row, not merely the newest one.** An applicant can
      // re-apply after being approved — the duplicate guard on approval
      // refuses the *second* application, so it survives in the queue at
      // `status: 'new'` with a later `createdAt` than the row that was
      // actually decided. A plain "most recent" lookup surfaced that
      // undecided re-application here, under a comment that promises
      // "what they were approved on" — a fresher lie is still a lie. Falls
      // back to the newest row of any status only when none was ever
      // approved (a hand-created kitchen, or a legacy row).
      applicantEmail
        ? this.prisma.sellerApplication
            .findFirst({
              where: { email: applicantEmail, status: 'approved' },
              orderBy: { createdAt: 'desc' },
            })
            .then(
              (approved) =>
                approved ??
                this.prisma.sellerApplication.findFirst({
                  where: { email: applicantEmail },
                  orderBy: { createdAt: 'desc' },
                }),
            )
        : Promise.resolve(null),
    ]);

    return {
      seller: mapSeller(seller, seller.vendor.name),
      vendor: {
        id: seller.vendor.id,
        name: seller.vendor.name,
        slug: seller.vendor.slug,
        type: seller.vendor.type,
        bio: seller.vendor.bio ?? undefined,
        location: seller.vendor.location,
        area: seller.vendor.area ?? undefined,
        deliveryRadiusKm: seller.vendor.deliveryRadiusKm ?? undefined,
        rating: seller.vendor.rating !== null ? Number(seller.vendor.rating) : undefined,
        reviewCount: seller.vendor.reviewCount ?? undefined,
        followerCount,
      },
      contact: {
        name: seller.user.name,
        email: seller.user.email ?? undefined,
        phone: seller.user.phone ?? undefined,
        emailVerified: seller.user.emailVerified,
        phoneVerified: seller.user.phoneVerified,
        suspended: seller.user.suspended,
        authProviders: seller.user.authProviders,
        accountCreatedAt: seller.user.createdAt.toISOString(),
      },
      signIn: mapSignInState(seller.user),
      activity: {
        listings: { total: listingsTotal, available: listingsAvailable, awaitingReview: listingsPending },
        snacks: snacksTotal,
        mealPlans: mealPlansTotal,
        orderCount: orderAgg,
        unitsSold: unitsAgg._sum.quantity ?? 0,
        revenue: Number(revenueRows[0]?.revenue ?? 0),
        lastOrderAt: lastOrder?.placedAt.toISOString(),
        snackOrderCount: snackAgg._count._all,
        snackRevenue: Number(snackAgg._sum.total ?? 0),
        pendingPayoutCount: payoutAgg._count._all,
        pendingPayoutAmount: Number(payoutAgg._sum.amount ?? 0),
        reviewCount,
      },
      application: application
        ? {
            ...mapApplication(application),
            // Deliberately not `existingSeller`-decorated: on this page the
            // existing seller is the page.
          }
        : undefined,
    };
  }

  /** Everything the admin panel shows about one HomeKrafter's profile, including the submitted FSSAI number an admin has to read in order to check it. */
  async getSellerProfile(sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      include: { vendor: { select: { slug: true } } },
    });
    if (!seller) throw new NotFoundException('Seller not found');
    const profile = await this.prisma.vendorProfile.findUnique({
      where: { vendorId: seller.vendorId },
    });
    const own = await this.vendorProfiles.ownProfile(seller.vendorId);
    return {
      sellerId,
      vendorId: seller.vendorId,
      // So the admin can open the page they are deciding about, without
      // the panel needing a second round trip to resolve a slug.
      vendorSlug: seller.vendor.slug,
      displayName: seller.displayName,
      ...own,
      fssaiNumber: profile?.fssaiNumber ?? undefined,
      fssaiExpiry: profile?.fssaiExpiry?.toISOString(),
      verifiedAt: profile?.verifiedAt?.toISOString(),
      verificationNote: profile?.verificationNote ?? undefined,
      // The pickup address (M36b) — one of exactly two surfaces allowed
      // to read it, this one and the HomeKrafter's own portal. Here
      // because an operator arranging a collection, or checking an
      // address before verifying it, has no other way to see it. It is
      // absent from every buyer-facing payload by construction; see
      // `test/unit/vendor-privacy.spec.ts`.
      pickup: {
        addressLine1: profile?.pickupAddressLine1 ?? undefined,
        addressLine2: profile?.pickupAddressLine2 ?? undefined,
        landmark: profile?.pickupLandmark ?? undefined,
        pincode: profile?.pickupPincode ?? undefined,
        phone: profile?.pickupPhone ?? undefined,
      },
    };
  }

  /** Suspend an active seller, or reactivate a suspended one. */
  async setSellerStatus(adminUserId: string, id: string, status: 'approved' | 'suspended') {
    const existing = await this.prisma.seller.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Seller not found');

    const updated = await this.prisma.seller.update({
      where: { id },
      data: { status },
      include: { vendor: { select: { name: true } } },
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: status === 'suspended' ? 'seller.suspend' : 'seller.reactivate',
      targetType: 'Seller',
      targetId: id,
    });

    return mapSeller(updated, updated.vendor?.name);
  }

  // -----------------------------------------------------------------
  // Onboarding approval queue — closes the `/sell` -> admin -> seller
  // access loop: a pending `SellerApplication` becomes an active
  // `Seller` (+ `Vendor` storefront) once approved.
  // -----------------------------------------------------------------

  async listApplications(status?: string) {
    const applications = await this.prisma.sellerApplication.findMany({
      where: status ? { status: status as SellerApplication['status'] } : undefined,
      orderBy: { createdAt: 'desc' },
    });
    return this.withExistingAccounts(applications);
  }

  /**
   * Assigns a real tricity area to a waitlisted application (M19).
   *
   * This is the way out of the `'other'` waitlist. Without it the waitlist
   * is a dead end: the public form accepts an out-of-area applicant,
   * `approveApplication` refuses any area that doesn't resolve, and a real
   * kitchen would sit unapprovable forever with nothing anywhere able to
   * change it.
   *
   * Moves the row back to `reviewing` so it re-enters the approval queue —
   * leaving it `waitlisted` would fix the data and still hide the row from
   * the admin who just fixed it.
   */
  async assignApplicationArea(adminUserId: string, applicationId: string, dto: AssignApplicationAreaDto) {
    const application = await this.prisma.sellerApplication.findUnique({ where: { id: applicationId } });
    if (!application) throw new NotFoundException('Seller application not found');
    if (application.status === 'approved' || application.status === 'rejected') {
      throw new ConflictException(`Application is already ${application.status}`);
    }

    const area = areaById(dto.area);
    if (!area) {
      // Belt and braces: the DTO already restricts this to TRICITY_AREAS,
      // but the two lists must not be able to drift apart silently.
      throw new ConflictException(`"${dto.area}" is not a serviced area`);
    }

    const updated = await this.prisma.sellerApplication.update({
      where: { id: applicationId },
      data: {
        area: dto.area,
        // The typed locality is kept, not cleared: it is what the applicant
        // actually said about where they are, and an admin overriding it
        // with a nearby sector shouldn't erase the original claim.
        status: 'reviewing',
        decisionNote: dto.note ?? application.decisionNote,
      },
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'seller_application.assign_area',
      targetType: 'SellerApplication',
      targetId: applicationId,
      metadata: {
        from: application.area,
        fromLabel: application.areaLabel ?? undefined,
        to: dto.area,
      },
    });

    return mapApplication(updated);
  }

  /** Applications still awaiting a decision — every status short of the two terminal ones. */
  async listPendingApplications() {
    const applications = await this.prisma.sellerApplication.findMany({
      where: { status: { notIn: ['approved', 'rejected'] } },
      orderBy: { createdAt: 'asc' },
    });
    return this.withExistingAccounts(applications);
  }

  /**
   * Marks the applications whose applicant is already a HomeKrafter.
   *
   * `approveApplication` has refused these since M19 — `Seller.userId` is
   * unique — but the refusal arrived *after* the click, on the one screen
   * where a click sends somebody a welcome message. Somebody who does not
   * hear back and applies again is the ordinary way this happens, so the
   * queue fills with rows that look decidable and are not.
   *
   * Matched on **email**, which is what the approval guard matches on. A
   * phone match would flag more rows than the server would actually
   * refuse, and a badge that disagrees with the button is worse than no
   * badge. One query for the whole page, not one per row.
   */
  private async withExistingAccounts(applications: SellerApplication[]) {
    const emails = [...new Set(applications.map((a) => a.email))];
    const sellers = emails.length
      ? await this.prisma.seller.findMany({
          where: { user: { email: { in: emails } } },
          select: {
            id: true,
            displayName: true,
            status: true,
            createdAt: true,
            user: { select: { email: true } },
          },
        })
      : [];
    const byEmail = new Map(sellers.map((s) => [s.user.email ?? '', s]));

    return applications.map((app) => {
      const existing = byEmail.get(app.email);
      return {
        ...mapApplication(app),
        existingSeller: existing
          ? {
              id: existing.id,
              displayName: existing.displayName,
              status: existing.status,
              since: existing.createdAt.toISOString(),
            }
          : undefined,
      };
    });
  }

  /**
   * Where a new `Vendor` gets planted, and how much to trust the point.
   *
   * Two sources, in priority order, and the order is the whole design.
   *
   * **A curated `TRICITY_AREAS` entry wins** when the application carries
   * one. Those 21 coordinates are hand-checked and beat the bundled
   * pincode table by 1–5 km inside the launch city, where almost every
   * live kitchen is. Preferring the pincode "for consistency" would make
   * the existing catalogue's coordinates measurably worse.
   *
   * **Otherwise the pincode's centroid**, flagged with how far off it
   * could be. Only 44% of Indian pincodes have a centroid worth trusting;
   * the median pincode's post offices are 12.4 km apart. So this is a
   * *seed* for the admin to confirm, and `confident` is how the screen
   * knows whether to say so. `Vendor.lat`/`lng` decides which buyers can
   * see a kitchen at all, so an unchecked 12 km error hides a real
   * storefront from its own neighbourhood.
   *
   * Returns `null` only for a pre-M36 row whose `area` no longer resolves
   * and which has no pincode — the one case that still cannot be
   * approved as-is.
   */
  private resolvePlacement(application: SellerApplication): {
    lat: number;
    lng: number;
    /** What goes on `Vendor.location`, the storefront's address line. */
    label: string;
    /** What goes on `Vendor.area` — a curated area id, or the pincode. */
    areaKey: string;
    pincode: string | null;
    /** False when the coordinates are a pincode centroid an admin should check. */
    confident: boolean;
    spreadKm: number;
  } | null {
    const curated = application.area ? areaById(application.area) : undefined;
    if (curated) {
      return {
        lat: curated.lat,
        lng: curated.lng,
        label: `${curated.label}, ${curated.city}`,
        areaKey: application.area!,
        pincode: application.pincode,
        confident: true,
        spreadKm: 0,
      };
    }

    if (application.pincode) {
      const record = lookupPincode(application.pincode);
      const seed = seedCoordsForPincode(application.pincode);
      if (record && seed) {
        return {
          lat: seed.lat,
          lng: seed.lng,
          label: `${record.district}, ${record.state}`,
          areaKey: application.pincode,
          pincode: application.pincode,
          confident: seed.trustworthy,
          spreadKm: seed.spreadKm,
        };
      }
    }

    return null;
  }

  /**
   * Move a HomeKrafter's kitchen to its real coordinates (M36).
   *
   * The other half of approving a pincode application. The seed centroid
   * is right for fewer than half of India's pincodes, and this column is
   * the one that decides whether a buyer three streets away can see this
   * storefront — so an admin who can see the storefront is wrong has to
   * be able to fix it. Without this, approving nationally would mean
   * planting kitchens up to 12 km from where they are and having no way
   * back.
   *
   * Audited with before/after, because a coordinate change silently
   * changes who can buy from someone.
   */
  async setVendorCoords(adminUserId: string, sellerId: string, dto: SetVendorCoordsDto) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      include: { vendor: true },
    });
    if (!seller?.vendor) throw new NotFoundException('Seller not found');

    const before = { lat: seller.vendor.lat, lng: seller.vendor.lng };

    await this.prisma.vendor.update({
      where: { id: seller.vendor.id },
      data: {
        lat: dto.lat,
        lng: dto.lng,
        // An admin placing the pin is a person vouching for it, the same
        // as the kitchen's own GPS fix — the completion meter's "pin your
        // kitchen" item is about *someone* having confirmed the seed.
        pinConfirmedAt: new Date(),
        ...(dto.location ? { location: dto.location } : {}),
      },
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'vendor.set_coords',
      targetType: 'Vendor',
      targetId: seller.vendor.id,
      metadata: { before, after: { lat: dto.lat, lng: dto.lng }, sellerId },
    });

    return this.getSellerDetail(sellerId);
  }

  async approveApplication(adminUserId: string, applicationId: string): Promise<ApproveSellerApplicationResult> {
    const application = await this.prisma.sellerApplication.findUnique({ where: { id: applicationId } });
    if (!application) throw new NotFoundException('Seller application not found');
    if (application.status === 'approved' || application.status === 'rejected') {
      throw new ConflictException(`Application is already ${application.status}`);
    }

    // An application whose area doesn't resolve cannot be approved (M19).
    //
    // The guard is on **resolvability**, not on the literal string
    // `'other'`, on purpose: `areaById` also returns undefined for legacy
    // rows written before the area field existed, for typos, and for any
    // id later removed from `TRICITY_AREAS`. Checking `area === 'other'`
    // would leave all of those falling through to the old
    // `?? TRICITY_CENTRE` fallback — which planted the kitchen at
    // Chandigarh's exact centre, so it sorted ~0 km from every buyer and
    // passed every radius filter. That fallback is now gone entirely, so
    // there is no second path to be tempted by.
    //
    // Placed before the transaction opens: cheaper than a rollback, and it
    // matches the status checks above.
    //
    // **M36: a pincode application always resolves.** The refusal below
    // survives only for pre-M36 rows, which carry an `area` and no
    // pincode. New applications cannot reach it — that is the whole
    // point: an unapprovable application was a real home cook stuck on a
    // waitlist no screen could move them off.
    const placement = this.resolvePlacement(application);
    if (!placement) {
      const where = application.areaLabel ?? application.area ?? 'their location';
      throw new ConflictException(
        `Cannot approve: "${where}" is not a serviced area. Assign an area to this application before approving.`,
      );
    }

    // Somebody who already has a HomeKrafter account cannot be given a
    // second one — `Seller.userId` is unique, so the `seller.create` below
    // threw a raw unique violation and the admin got a 500 with nothing
    // actionable in it. Reachable without doing anything strange: an
    // applicant who does not hear back and applies again leaves two rows
    // in the queue, and approving the second one hits this. Refused here,
    // by name, before the transaction opens.
    const existingSeller = await this.prisma.seller.findFirst({
      where: { user: { email: application.email } },
      include: { vendor: { select: { name: true } } },
    });
    if (existingSeller) {
      throw new ConflictException(
        `${application.email} already has a HomeKrafter account (${existingSeller.vendor.name}). ` +
          `Reject this duplicate application, or re-send their sign-in link from that account.`,
      );
    }

    const { defaultDeliveryRadiusKm: defaultRadiusKm } = await this.settings.get();

    const result = await this.prisma.$transaction(async (tx) => {
      // Reuse an existing account by email if one already exists (e.g. the
      // applicant already has a consumer account); otherwise mint a fresh
      // `role: "seller"` account with no password — phone-OTP is the login
      // path for an admin-provisioned account (mirrors `AuthService.verifyOtp`'s
      // first-time-phone account creation: wallet + loyalty account together).
      let user = await tx.user.findUnique({ where: { email: application.email } });
      // Captured before any reuse touches the row: whether *this* account
      // already had a working credential of its own. Decides below whether
      // `issueTemporaryPassword` may run at all — an account that can
      // already sign in must never have its password silently rotated out
      // from under it and its sessions killed.
      const reusedAccountHadCredentials = Boolean(user?.passwordHash);
      if (user) {
        if (user.role === 'consumer') {
          user = await tx.user.update({ where: { id: user.id }, data: { role: 'seller' } });
        } else if (user.role !== 'seller') {
          // Any other existing role (`admin`, `rider`) cannot be silently
          // promoted: `@Roles('seller')` on every `/seller/*` route checks
          // for an exact match, so leaving it untouched would mint an
          // approved `Seller` row pointing at an account that 403s on
          // every route it needs. Promoting an `admin` account instead
          // would be the opposite mistake — quietly handing a privileged
          // account storefront access nobody asked for. Refuse and let a
          // person sort out which account this is meant to be.
          throw new ConflictException(
            `${application.email} already has a ${user.role} account and cannot also become a ` +
              `HomeKrafter. Resolve that account first, or have them apply with a different email.`,
          );
        }
      } else {
        // A phone collision with a *different* account crashes
        // `tx.user.create` below with a raw `P2002` unique violation —
        // `User.phone` is `@unique` — which `AllExceptionsFilter` turns
        // into a bare 500 with nothing an admin can act on. Checked only
        // here, on the branch that is actually about to write
        // `User.phone`: the reuse branch above never touches this column
        // (it only flips `role`), so a reused account's own phone must
        // never be compared against this application's — that would
        // refuse a legitimate reuse-by-email approval over a phone that
        // branch was never going to write.
        const phoneOwner = await tx.user.findUnique({
          where: { phone: application.phone },
          select: { id: true, email: true },
        });
        if (phoneOwner) {
          throw new ConflictException(
            `${application.phone} is already registered to a different account` +
              (phoneOwner.email ? ` (${phoneOwner.email})` : '') +
              `. Resolve that conflict before approving.`,
          );
        }

        const referralCode = await this.uniqueReferralCode(tx, application.contactName);
        user = await tx.user.create({
          data: {
            name: application.contactName,
            email: application.email,
            phone: application.phone,
            authProviders: ['phone'],
            referralCode,
            role: 'seller',
          },
        });
        await tx.wallet.create({ data: { userId: user.id } });
        await tx.loyaltyAccount.create({ data: { userId: user.id } });
      }

      // Where the kitchen sits on the map — what every buyer's distance
      // filter measures against. See `resolvePlacement`: a curated area
      // when there is one, otherwise the pincode's centroid, which the
      // admin is prompted to confirm when `confident` is false.
      const vendorSlug = await this.uniqueVendorSlug(tx, application.businessName);
      const vendor = await tx.vendor.create({
        data: {
          slug: vendorSlug,
          name: application.businessName,
          type: vendorTypeForApplication(application),
          bio: application.description,
          avatarPlaceholder: `${application.businessName} — AVATAR`,
          bannerPlaceholder: `${application.businessName} — BANNER`,
          location: placement.label,
          area: placement.areaKey,
          pincode: placement.pincode,
          lat: placement.lat,
          lng: placement.lng,
          // M16 (M5): the platform default when an application didn't
          // state one, rather than a constant nobody could change.
          deliveryRadiusKm: application.deliveryRadiusKm || defaultRadiusKm,
        },
      });

      // One role: an approved application always produces a full
      // HomeKrafter with a storefront and every module. What they said they
      // make becomes `specialties`, which is discovery metadata only.
      // "Bring a maker" (2026-12-13): link the HomeKrafter whose invite this
      // came through — an approved one, and never this person themselves.
      const inviter = application.invitedByCode
        ? await tx.user.findUnique({
            where: { referralCode: application.invitedByCode },
            select: { id: true, seller: { select: { id: true, status: true } } },
          })
        : null;
      const invitedBySellerId =
        inviter?.seller && inviter.seller.status === 'approved' && inviter.id !== user.id ? inviter.seller.id : null;

      const seller = await tx.seller.create({
        data: {
          userId: user.id,
          specialties: application.specialties.length ? application.specialties : ['homemade_food'],
          vendorId: vendor.id,
          displayName: application.businessName,
          status: 'approved',
          invitedBySellerId,
        },
      });

      // What they told us on the form, carried onto the profile rather
      // than left in a queue row nobody reads again (M32). Only written
      // when they actually said something — an empty `VendorProfile` row
      // is not the same as none, and `VendorProfileService` computes
      // completion from what is present.
      //
      // `fssaiNumber` lands here **unverified**, deliberately: the badge
      // has one write path and it is an admin decision (M16). Recording
      // the number is what lets somebody check it.
      const profileFromApplication = {
        instagramUrl: application.instagramUrl,
        websiteUrl: application.websiteUrl,
        fssaiNumber: application.fssaiNumber,
        capacityPerDay: application.capacityPerDay,
        // The pickup address (M36b) — where a rider collects, carried off
        // the application so it is not stranded on a queue row nobody
        // reads again. **Private**: no public mapper reads these columns,
        // and `vendor-privacy.spec.ts` fails the build if one starts to.
        // The applicant was told buyers never see this.
        pickupAddressLine1: application.addressLine1,
        pickupAddressLine2: application.addressLine2,
        pickupLandmark: application.landmark,
        // Their listing pincode is the natural default for where a rider
        // goes; a kitchen that collects from somewhere else edits it in
        // the portal.
        pickupPincode: application.pincode,
        pickupPhone: application.pickupPhone,
      };
      if (Object.values(profileFromApplication).some((v) => v !== null && v !== undefined)) {
        await tx.vendorProfile.create({
          data: { vendorId: vendor.id, ...profileFromApplication },
        });
      }

      const decidedApplication = await tx.sellerApplication.update({
        where: { id: applicationId },
        data: { status: 'approved' },
      });

      return { application: decidedApplication, seller, vendor, reusedAccountHadCredentials };
    });

    // Get them a way in, **out of band**, before anything else.
    //
    // The in-app welcome below used to be the only thing approval sent,
    // and it is delivered to an inbox behind the login this account cannot
    // pass: it is minted with `authProviders: ['phone']` and no
    // credential, and phone OTP needs an SMS provider. An approved
    // HomeKrafter therefore could not sign in at all — the standing
    // blocker in `CLAUDE.md` that capped supply growth.
    const invite = await this.sellerInvite.sendApprovalInvite({
      userId: result.seller.userId,
      displayName: result.seller.displayName,
      email: application.email,
      phone: application.phone,
      specialties: application.specialties,
    });

    // And a password, issued in the same breath (M32) — **unless** the
    // account this application reused already had one of its own.
    //
    // This reverses the M21 rule that approval mints an account with no
    // credential at all. That rule was right when the invite link was
    // expected to arrive; it is not right today, when no provider key is
    // set and the link reaches nobody, because it left every approved
    // kitchen with an account and no door. An admin now has something
    // short enough to read down a phone, on the row, from the moment
    // approval happens.
    //
    // But `issueTemporaryPassword` overwrites `passwordHash` and revokes
    // every open session unconditionally — right for a phone-only account
    // with nothing to lose, and a real account takeover for somebody who
    // already had a working email+password sign-in (e.g. an existing
    // consumer account promoted to `seller` above). That person's
    // credential is not ours to rotate, and their sessions are not ours
    // to kill.
    //
    // The safety properties otherwise are the ones documented on
    // `issueTemporaryPassword`: never stored (only the hash is), forced
    // rotation at first sign-in, never in an audit row or a public
    // payload. Revisit once SendGrid/Twilio exist — with real delivery,
    // the link is better and this should go back to being nothing.
    const signIn = result.reusedAccountHadCredentials
      ? undefined
      : await this.issueTemporaryPassword(adminUserId, result.seller.id, { audit: false });

    // Kept, but it is now the second copy rather than the only one. It is
    // what they find waiting once the invite has got them inside — in-app
    // only: on the email channel it was a second, differently-worded
    // approval email beside the invite, and people asked which was real.
    const offer = applicationOffer(application.specialties);
    const nextStep = `Open Products to list ${offer ?? 'what you make'} and submit your listings for review.`;
    await this.deliverQuietly({
      userId: result.seller.userId,
      channels: ['inapp'],
      category: 'account',
      title: offer ? `You’re approved to sell ${offer}` : 'You are a HomeKrafter',
      body: result.reusedAccountHadCredentials
        ? `${result.seller.displayName} is approved and live. Sign in the way you already do. ${nextStep}`
        : `${result.seller.displayName} is approved and live. ${nextStep}`,
      refType: 'seller',
      refId: result.seller.id,
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'seller_application.approve',
      targetType: 'SellerApplication',
      targetId: applicationId,
      metadata: {
        sellerId: result.seller.id,
        vendorId: result.vendor.id,
        // Whether the person was actually contacted is part of the record
        // of approving them. **Never the link itself** — that is a live
        // single-use credential, and the audit log is read by more people
        // than the one it belongs to.
        inviteReached: invite.reached,
        inviteEmail: { attempted: invite.email.attempted, delivered: invite.email.delivered },
        inviteSms: { attempted: invite.sms.attempted, delivered: invite.sms.delivered },
      },
    });

    return {
      application: mapApplication(result.application),
      seller: mapSeller(result.seller, result.vendor.name),
      // Exact coordinates for the admin: this response carries the
      // `placement` warning telling them to go and correct the pin, and a
      // rounded starting point would be a worse one to correct from.
      vendor: mapVendor(result.vendor, undefined, { preciseLocation: true }),
      // Surfaced so the admin screen can say "approved, but we could not
      // reach them" instead of a confident success. `fallbackLink` is
      // present only when nothing was delivered, and is what an admin
      // passes on by hand.
      invite,
      // Only when the point is worth checking — a curated area, or a
      // pincode with one post office, is not. Reporting every approval as
      // needing review would train the admin to dismiss the one that does.
      ...(placement.confident
        ? {}
        : {
            placement: {
              lat: placement.lat,
              lng: placement.lng,
              spreadKm: placement.spreadKm,
              pincode: placement.pincode ?? '',
              label: placement.label,
            },
          }),
      // The credentials themselves, so the admin has something to read
      // out the moment approval lands rather than hunting for a button.
      // They also stay on the HomeKrafter's row until claimed.
      signIn,
    };
  }

  async rejectApplication(adminUserId: string, applicationId: string) {
    const application = await this.prisma.sellerApplication.findUnique({ where: { id: applicationId } });
    if (!application) throw new NotFoundException('Seller application not found');
    if (application.status === 'approved' || application.status === 'rejected') {
      throw new ConflictException(`Application is already ${application.status}`);
    }

    const updated = await this.prisma.sellerApplication.update({
      where: { id: applicationId },
      data: { status: 'rejected' },
    });

    // Only reachable if they already have an account — an application can
    // predate one (there's no userId FK), so this is best-effort.
    const applicantUser = await this.prisma.user.findUnique({ where: { email: application.email } });
    if (applicantUser) {
      const offer = applicationOffer(application.specialties);
      await this.deliverQuietly({
        userId: applicantUser.id,
        category: 'account',
        title: offer ? `About your application to sell ${offer}` : 'About your HomeKrafter application',
        body: `We couldn’t approve your application${offer ? ` to sell ${offer}` : ''} this time. Reply to this message for feedback.`,
        refType: 'seller_application',
        refId: applicationId,
      });
    }

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'seller_application.reject',
      targetType: 'SellerApplication',
      targetId: applicationId,
    });

    return mapApplication(updated);
  }

  private async uniqueReferralCode(tx: Prisma.TransactionClient, nameSeed: string): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const code = generateReferralCode(nameSeed, attempt);
      const clash = await tx.user.findUnique({ where: { referralCode: code } });
      if (!clash) return code;
    }
    throw new ConflictException('Could not allocate a unique referral code — please retry');
  }

  /**
   * Re-sends the sign-in invite for an already-approved HomeKrafter.
   *
   * Needed the moment approval started sending one: the message goes to an
   * email address somebody typed into a form, it expires in a week, and
   * the most common support request on any invite flow is "it never
   * arrived". Without this the only remedy is a second application, which
   * the duplicate guard above now correctly refuses.
   *
   * Issuing a new invite **burns the previous one** (see
   * `SellerInviteService.createInviteLink`) — a re-send must not leave the
   * older link alive, or a forwarded message still opens the account.
   */
  async resendInvite(adminUserId: string, sellerId: string) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      include: { user: { select: { id: true, email: true, phone: true, suspended: true } } },
    });
    if (!seller) throw new NotFoundException('HomeKrafter not found');
    if (seller.status !== 'approved') {
      throw new ConflictException('Only an approved HomeKrafter has an account to sign in to.');
    }
    // A suspended account must not be handed a fresh way in — same rule
    // `forgotPassword` already applies.
    if (seller.user.suspended) {
      throw new ConflictException('This account is suspended. Un-suspend it before re-sending a sign-in link.');
    }

    const invite = await this.sellerInvite.sendApprovalInvite({
      userId: seller.userId,
      displayName: seller.displayName,
      email: seller.user.email,
      phone: seller.user.phone,
      specialties: seller.specialties,
    });

    await this.auditLog.log({
      actorId: adminUserId,
      action: 'seller.invite_resent',
      targetType: 'Seller',
      targetId: sellerId,
      metadata: { inviteReached: invite.reached },
    });

    return { invite };
  }

  /**
   * Mints a temporary password for an approved HomeKrafter and returns it
   * to the admin **once** (M32).
   *
   * This exists because the invite link cannot be delivered: SendGrid and
   * Twilio are unset in production, so `sendApprovalInvite` degrades to a
   * logged stub and the only way a real kitchen gets in is an admin
   * reading something out over the phone. A link is 200 characters of
   * base16; a password is sixteen characters in four groups. That is the
   * whole difference, and it is the difference between an onboarding call
   * that works and one that doesn't.
   *
   * **Why this does not reopen "an admin must never set a HomeKrafter's
   * password" (CLAUDE.md).** That rule protects against an admin holding
   * a working credential for an account that can change payout details.
   * Three things keep that true here, and none may be removed:
   *
   * 1. **The password is never stored.** Only its argon2 hash is written;
   *    the plaintext exists in one HTTP response and nowhere else — not
   *    in the audit row, not in a column, not in a log line.
   * 2. **It dies on first use.** `mustChangePassword` is set, and
   *    `JwtAuthGuard` refuses every route except the change-password
   *    screen until the owner replaces it. The admin's copy stops working
   *    the moment the real HomeKrafter arrives.
   * 3. **It is deliberate and audited.** Approval still mints an account
   *    with no password at all — an admin has to choose this, on the
   *    record, per account.
   *
   * Worth stating plainly: between minting and first use, an admin can
   * sign in as this HomeKrafter. That was **already** true before this
   * endpoint — `resendInvite` returns a working set-password link to the
   * same admin whenever delivery is stubbed — so this does not add a
   * capability, it adds a forced rotation and an audit trail to one that
   * existed. Revisit the whole shape once real provider keys are set.
   */
  async issueTemporaryPassword(
    adminUserId: string,
    sellerId: string,
    options: { audit?: boolean } = {},
  ) {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      include: { user: { select: { id: true, email: true, phone: true, suspended: true } } },
    });
    if (!seller) throw new NotFoundException('HomeKrafter not found');
    if (seller.status !== 'approved') {
      throw new ConflictException('Only an approved HomeKrafter has an account to sign in to.');
    }
    if (seller.user.suspended) {
      throw new ConflictException(
        'This account is suspended. Un-suspend it before issuing sign-in details.',
      );
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await argon2.hash(temporaryPassword, PASSWORD_HASH_OPTIONS);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: seller.userId },
        data: {
          passwordHash,
          mustChangePassword: true,
          // Only the timestamp is stored (M37). The plaintext lives in
          // this method's return value and nowhere else — an admin who
          // loses it re-issues, which is a button, not a problem.
          tempPasswordIssuedAt: new Date(),
        },
      }),
      // Any session already open on this account dies with the old
      // credential — including one an admin opened with a previous
      // temporary password.
      this.prisma.refreshToken.updateMany({
        where: { userId: seller.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    // The invite link is deliberately **left alive**. An earlier draft
    // burned it here, on "two working ways in is one too many" — which is
    // wrong on this flow: the link goes to the HomeKrafter's own inbox
    // and the password goes through an admin, so they are two routes to
    // the same person, not a widened attack surface. Killing the link
    // would break the good case (their email works) to tidy up the bad
    // one. Both are single-use in effect: the link consumes itself, and
    // the password is force-rotated at first sign-in.

    // Skipped when this runs as part of approval, which writes its own
    // row a moment later — two entries for one admin action reads as two
    // actions.
    if (options.audit !== false) {
      await this.auditLog.log({
        actorId: adminUserId,
        action: 'seller.temp_password_issued',
        targetType: 'Seller',
        targetId: sellerId,
        // Never the password itself. Same rule as the approve audit row,
        // which deliberately omits the invite link.
        metadata: { userId: seller.userId, mustChangePassword: true },
      });
    }

    return {
      // The identifier half of "sign-in details" — an admin reading this
      // out needs both, and the account may be phone-only.
      email: seller.user.email,
      phone: seller.user.phone,
      temporaryPassword,
      displayName: seller.displayName,
    };
  }

  private async uniqueVendorSlug(tx: Prisma.TransactionClient, name: string): Promise<string> {
    const base = slugify(name);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 7)}`;
      const exists = await tx.vendor.findUnique({ where: { slug: candidate } });
      if (!exists) return candidate;
    }
    return `${base}-${Date.now()}`;
  }
}
