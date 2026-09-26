import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { AppConfig } from '../../config/configuration';
import { PrismaService } from '../../prisma/prisma.service';
import { PUBLICLY_LISTED } from '../../catalog/moderation';
import { distanceKm } from '../../common/geo';
import { cellBoundary, cellCentre, cellsCoveringBox, cellsForCircle, isZoneCell, zoneCellFor } from '../../rider/h3';
import { loadHeldCells } from '../../rider/zone-cells';
import { zoneForCell } from '../../rider/zones';
import { AdminAuditLogService } from '../audit-log.service';
import { CreateZoneDto } from './dto/create-zone.dto';
import { UpdateZoneDto } from './dto/update-zone.dto';
import { SetZoneCellsDto } from './dto/set-zone-cells.dto';
import { mapZone } from './riders.mapper';
import {
  CELLS_CHANGED_SENTENCE,
  GRID_CIRCLE_PAD_KM,
  MAX_CELL_DISTANCE_FROM_ZONE_KM,
  MAX_KITCHENS_LISTED,
  MAX_ZONE_CELLS,
  heldByOthersSentence,
  tricityGridBox,
} from './zone-grid';

/** A job in one of these states is over and needs no zone; anything else waiting in a gap is "unzoned open". */
const CLOSED_JOB_STATUSES = ['delivered', 'failed', 'cancelled', 'returned'] as const;

/** Outline vertices and centres go over the wire to five decimals (~1 m) — the editor draws hexagons, not surveys. */
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/**
 * `DeliveryZone` admin (D5 circles, R7 hexagons). A zone is still the named
 * business object; its **cells** (`DeliveryZoneCell`, res-7 H3) are what
 * decide membership once `RIDER_ZONES_H3` is on, and are written and shadow-checked
 * before then. The dispatch math itself lives in `src/rider/{zones,zone-eligibility}.ts`.
 *
 * No cell id is ever put in a sentence here: an id is plumbing, so every
 * refusal names zones, and the ids exist only as opaque keys in the API.
 */
@Injectable()
export class AdminRiderZonesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /** Cells held per zone, counted from rows (never a stored counter). */
  private async cellCounts(): Promise<Map<string, number>> {
    const rows = await this.prisma.deliveryZoneCell.groupBy({ by: ['zoneId'], _count: { _all: true } });
    return new Map(rows.map((row) => [row.zoneId, row._count._all]));
  }

  async list() {
    const [zones, counts] = await Promise.all([
      this.prisma.deliveryZone.findMany({ orderBy: { name: 'asc' } }),
      this.cellCounts(),
    ]);
    return zones.map((zone) => mapZone(zone, counts.get(zone.id) ?? 0));
  }

  async create(adminId: string, dto: CreateZoneDto) {
    const existing = await this.prisma.deliveryZone.findUnique({ where: { name: dto.name } });
    if (existing) {
      throw new ConflictException(`A zone named "${dto.name}" already exists.`);
    }

    const radiusKm = dto.radiusKm ?? 6;

    // The circle is now "where the map opens, and the starter set" — derive the
    // res-7 cells whose centroid falls inside it, minus any a zone already holds
    // (a new zone never steals a cell; the old nearest-centre tie-break is gone,
    // and this is the one moment overlap is settled, by the admin creating the
    // second zone). Same transaction as the zone, so there is no zone with a half
    // written set. `skipDuplicates` (ON CONFLICT DO NOTHING) makes a concurrent
    // claim on the same cell lose quietly instead of failing the create.
    const { zone, cellCount } = await this.prisma.$transaction(async (tx) => {
      const created = await tx.deliveryZone.create({
        data: { name: dto.name, city: dto.city, centerLat: dto.centerLat, centerLng: dto.centerLng, radiusKm },
      });
      const starter = cellsForCircle({ lat: dto.centerLat, lng: dto.centerLng }, radiusKm);
      const taken = starter.length
        ? new Set((await tx.deliveryZoneCell.findMany({ where: { cell: { in: starter } }, select: { cell: true } })).map((c) => c.cell))
        : new Set<string>();
      const free = starter.filter((cell) => !taken.has(cell));
      const written = free.length
        ? await tx.deliveryZoneCell.createMany({ data: free.map((cell) => ({ zoneId: created.id, cell })), skipDuplicates: true })
        : { count: 0 };
      return { zone: created, cellCount: written.count };
    });

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider_zone.create',
      targetType: 'DeliveryZone',
      targetId: zone.id,
      metadata: { name: zone.name, city: zone.city, radiusKm: zone.radiusKm, starterCells: cellCount },
    });

    return mapZone(zone, cellCount);
  }

  async update(adminId: string, id: string, dto: UpdateZoneDto) {
    const zone = await this.prisma.deliveryZone.findUnique({ where: { id } });
    if (!zone) {
      throw new NotFoundException('Zone not found.');
    }
    if (dto.name && dto.name !== zone.name) {
      const duplicate = await this.prisma.deliveryZone.findUnique({ where: { name: dto.name } });
      if (duplicate) {
        throw new ConflictException(`A zone named "${dto.name}" already exists.`);
      }
    }

    // `isActive: false` closes a zone; its cells are KEPT and stop matching
    // (`zoneForCell` ignores an inactive holder), so reopening loses nothing —
    // and a closed zone's cells stay taken, so nobody else can claim them by accident.
    const updated = await this.prisma.deliveryZone.update({
      where: { id },
      data: {
        name: dto.name,
        city: dto.city,
        centerLat: dto.centerLat,
        centerLng: dto.centerLng,
        radiusKm: dto.radiusKm,
        isActive: dto.isActive,
      },
    });

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider_zone.update',
      targetType: 'DeliveryZone',
      targetId: id,
      metadata: { ...dto },
    });

    return mapZone(updated, await this.prisma.deliveryZoneCell.count({ where: { zoneId: id } }));
  }

  /**
   * `GET /admin/riders/zones/grid` — every cell the editor can paint, with its
   * outline and who holds it. Candidates: the tricity landmarks' box (padded), every
   * held cell (so a zone painted elsewhere is never invisible) and the neighbourhood
   * of every zone's own circle (so a zone outside the landmark box can grow). A
   * stable order (by cell id) so two reads of an unchanged map are identical.
   * `zoneId` is the holder even when that zone is closed — the editor names it.
   */
  async grid() {
    const [zones, held] = await Promise.all([
      this.prisma.deliveryZone.findMany({ select: { centerLat: true, centerLng: true, radiusKm: true } }),
      this.prisma.deliveryZoneCell.findMany({ select: { cell: true, zoneId: true } }),
    ]);

    const candidates = new Set<string>(cellsCoveringBox(tricityGridBox()));
    for (const row of held) candidates.add(row.cell);
    for (const zone of zones) {
      for (const cell of cellsForCircle({ lat: zone.centerLat, lng: zone.centerLng }, zone.radiusKm + GRID_CIRCLE_PAD_KM)) {
        candidates.add(cell);
      }
    }

    const holderOf = new Map(held.map((row) => [row.cell, row.zoneId]));
    return {
      cells: [...candidates].sort().map((cell) => {
        const centre = cellCentre(cell);
        return {
          cell,
          center: { lat: round5(centre.lat), lng: round5(centre.lng) },
          boundary: cellBoundary(cell).map((v) => ({ lat: round5(v.lat), lng: round5(v.lng) })),
          zoneId: holderOf.get(cell) ?? null,
        };
      }),
    };
  }

  /**
   * `GET /admin/riders/zones/coverage` — what the zones do not cover. Numbers and
   * kitchen *names* only: never a pickup address, never a coordinate, never a cell.
   *
   * A "kitchen" is a `Vendor` with at least one listing a buyer can see
   * (`PUBLICLY_LISTED` and `isAvailable`, the two switches that stay separate);
   * it is "outside" when its pickup cell is held by no **active** zone — the
   * cell it *would* be dispatched in if a job were made today, which is exactly
   * what fails open. `cellsDecide` echoes the flag so the screen can say whether
   * this is a warning or a forecast.
   */
  async coverage() {
    const [activeZones, cellsHeld, held, kitchens, unzonedOpenJobs] = await Promise.all([
      this.prisma.deliveryZone.count({ where: { isActive: true } }),
      this.prisma.deliveryZoneCell.count({ where: { zone: { isActive: true } } }),
      loadHeldCells(this.prisma),
      this.prisma.vendor.findMany({
        where: { products: { some: { ...PUBLICLY_LISTED, isAvailable: true } } },
        select: { id: true, name: true, location: true, lat: true, lng: true },
      }),
      this.prisma.deliveryJob.count({ where: { zoneId: null, status: { notIn: [...CLOSED_JOB_STATUSES] } } }),
    ]);

    const outside = kitchens
      .filter((kitchen) => zoneForCell(zoneCellFor({ lat: kitchen.lat, lng: kitchen.lng }), held) === null)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

    return {
      cellsDecide: this.config.get('rider.zonesH3', { infer: true }) === true,
      activeZones,
      cellsHeld,
      kitchensOutside: outside
        .slice(0, MAX_KITCHENS_LISTED)
        .map((kitchen) => ({ vendorId: kitchen.id, name: kitchen.name, location: kitchen.location })),
      kitchensOutsideTotal: outside.length,
      unzonedOpenJobs,
    };
  }

  /**
   * `PUT /admin/riders/zones/:id/cells` — replace the zone's whole cell set.
   *
   * All or nothing, in one transaction that first locks the zone's row (two
   * admins saving the same zone take turns, and each one's before/after counts
   * are true). A cell another zone holds is a **409 naming that zone** and nothing
   * changes — uniqueness of a cell is the feature; it is what deleted the circles'
   * overlap tie-break. Two zones racing for one free cell are settled by the
   * unique constraint: the loser's `P2002` is mapped to the same 409, so the
   * refusal reads the same whether the collision was seen or raced.
   *
   * Sentences name zones and never echo a cell id — the global exception filter
   * passes only `{ code, message }`, so the message is all a screen gets.
   */
  async setCells(adminId: string, id: string, dto: SetZoneCellsDto) {
    const zone = await this.prisma.deliveryZone.findUnique({ where: { id } });
    if (!zone) {
      throw new NotFoundException('Zone not found.');
    }

    const requested = this.validCells(dto.cells, zone);
    const requestedSet = new Set(requested);

    let outcome: { before: number; after: number; added: number; removed: number };
    try {
      outcome = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "DeliveryZone" WHERE id = ${id} FOR UPDATE`;

        const current = new Set((await tx.deliveryZoneCell.findMany({ where: { zoneId: id }, select: { cell: true } })).map((c) => c.cell));

        const holders = requested.length
          ? await tx.deliveryZoneCell.findMany({
              where: { cell: { in: requested }, zoneId: { not: id } },
              select: { zone: { select: { name: true } } },
            })
          : [];
        if (holders.length > 0) {
          throw new ConflictException(heldByOthersSentence(holders.map((h) => h.zone.name)));
        }

        const removed = [...current].filter((cell) => !requestedSet.has(cell));
        const added = requested.filter((cell) => !current.has(cell));
        if (removed.length > 0) {
          await tx.deliveryZoneCell.deleteMany({ where: { zoneId: id, cell: { in: removed } } });
        }
        if (added.length > 0) {
          await tx.deliveryZoneCell.createMany({ data: added.map((cell) => ({ zoneId: id, cell })) });
        }
        return { before: current.size, after: requested.length, added: added.length, removed: removed.length };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw await this.raceConflict(id, requested);
      }
      throw error;
    }

    await this.auditLog.log({
      actorId: adminId,
      action: 'rider_zone.cells_set',
      targetType: 'DeliveryZone',
      targetId: id,
      // Counts only: a list of 60 opaque ids is not something a reviewer can read.
      metadata: outcome,
    });

    return mapZone(zone, outcome.after);
  }

  /** The de-duplicated, validated cell list — or a 400 whose sentence echoes nothing that was sent. */
  private validCells(raw: unknown[], zone: { centerLat: number; centerLng: number }): string[] {
    const cells: string[] = [];
    for (const entry of raw) {
      if (!isZoneCell(entry)) {
        throw new BadRequestException('Every cell must be a cell from the zone map. Reload the map and try again.');
      }
      cells.push(entry);
    }
    const unique = [...new Set(cells)];
    if (unique.length > MAX_ZONE_CELLS) {
      throw new BadRequestException(`A zone can hold at most ${MAX_ZONE_CELLS} cells.`);
    }
    const centre = { lat: zone.centerLat, lng: zone.centerLng };
    if (unique.some((cell) => distanceKm(centre, cellCentre(cell)) > MAX_CELL_DISTANCE_FROM_ZONE_KM)) {
      throw new BadRequestException('Some of those cells are too far from this zone to belong to it.');
    }
    return unique;
  }

  /** After a unique-constraint race, name whoever won; if nobody holds them any more, say the map moved. */
  private async raceConflict(zoneId: string, requested: string[]): Promise<ConflictException> {
    const holders = await this.prisma.deliveryZoneCell.findMany({
      where: { cell: { in: requested }, zoneId: { not: zoneId } },
      select: { zone: { select: { name: true } } },
    });
    return new ConflictException(holders.length > 0 ? heldByOthersSentence(holders.map((h) => h.zone.name)) : CELLS_CHANGED_SENTENCE);
  }
}
