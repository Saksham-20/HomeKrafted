import { SellerApplication } from '@prisma/client';

/** Same shape `admin/sellers.service.ts`'s private `mapApplication` produces — kept in sync deliberately (both read the one `SellerApplication` table; a shared mapper wasn't worth the extra cross-module import for one small object literal). */
export function mapSellerApplication(app: SellerApplication) {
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
    areaLabel: app.areaLabel ?? undefined,
    deliveryRadiusKm: app.deliveryRadiusKm ?? undefined,
    description: app.description,
    // M32 — everything the standardised form added. All nullable: an
    // application filed before it existed simply didn't say.
    instagramUrl: app.instagramUrl ?? undefined,
    websiteUrl: app.websiteUrl ?? undefined,
    fssaiNumber: app.fssaiNumber ?? undefined,
    yearsMaking: app.yearsMaking ?? undefined,
    capacityPerDay: app.capacityPerDay ?? undefined,
    invitedByCode: app.invitedByCode ?? undefined,
    status: app.status,
    decisionNote: app.decisionNote ?? undefined,
    createdAt: app.createdAt.toISOString(),
  };
}
