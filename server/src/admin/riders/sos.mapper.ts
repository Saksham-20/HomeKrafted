import { Prisma } from '@prisma/client';

/** The one `include` every admin SOS read uses — a row is meaningless without who raised it and which delivery it was on. */
export const SOS_INCLUDE = {
  rider: {
    include: {
      user: { select: { name: true, phone: true } },
      homeZone: { select: { name: true } },
    },
  },
  job: { select: { id: true, status: true, order: { select: { orderNumber: true } } } },
  acknowledgedBy: { select: { id: true, name: true } },
  resolvedBy: { select: { id: true, name: true } },
} satisfies Prisma.RiderSosEventInclude;

export type SosRow = Prisma.RiderSosEventGetPayload<{ include: typeof SOS_INCLUDE }>;

/**
 * `AdminSos` — the admin queue's row (R4).
 *
 * Everything an admin needs to act without opening anything else: who
 * (name and **phone** — the first thing anyone does is call), where
 * (`lat`/`lng`, `null` when the app had no fix), which delivery, and the
 * two people who touched it. This is the admin surface; the rider's own
 * export carries only the fact of an alert (`rider-export.mapper.ts`).
 */
export function mapAdminSos(row: SosRow) {
  return {
    id: row.id,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    lat: row.lat,
    lng: row.lng,
    note: row.note,
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
    acknowledgedBy: row.acknowledgedBy ? { id: row.acknowledgedBy.id, name: row.acknowledgedBy.name } : null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedBy: row.resolvedBy ? { id: row.resolvedBy.id, name: row.resolvedBy.name } : null,
    rider: {
      id: row.rider.id,
      // The rider's typed name, else the account's — an applicant who has
      // not filled the form in yet still has the second.
      name: row.rider.fullName ?? row.rider.user.name,
      phone: row.rider.user.phone,
      vehicleType: row.rider.vehicleType,
      zoneName: row.rider.homeZone?.name ?? null,
    },
    job: row.job
      ? { id: row.job.id, orderRef: row.job.order?.orderNumber ?? null, status: row.job.status }
      : null,
  };
}

export type AdminSos = ReturnType<typeof mapAdminSos>;
