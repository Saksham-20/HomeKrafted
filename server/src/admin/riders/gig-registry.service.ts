import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminAuditLogService } from '../audit-log.service';
import { GigRegistryQueryDto } from './dto/gig-registry.query.dto';
import { GigRegistryRider, buildGigRegistryCsv, parseRegistryRange } from './gig-registry';

/**
 * `GET /admin/riders/export/gig-registry` (R4) — see `gig-registry.ts` for
 * what the file is and is not.
 *
 * **The audit row records the range and the row count, never the rows.**
 * The rows are people's names, dates of birth and phone numbers; the audit
 * log is read by more admins than may download this file, and a log that
 * quietly held a copy of it would be a second export with weaker access
 * control. What the log has to answer is "who took a copy, of what
 * period, and how big" — and that is all it holds.
 */
@Injectable()
export class AdminGigRegistryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
  ) {}

  async build(adminId: string, query: GigRegistryQueryDto): Promise<{ filename: string; csv: string }> {
    const range = parseRegistryRange(query.from, query.to);
    if ('error' in range) throw new BadRequestException(range.error);

    const rows = await this.prisma.rider.findMany({
      where: {
        OR: [
          { approvedAt: { gte: range.start, lt: range.endExclusive } },
          { exitedAt: { gte: range.start, lt: range.endExclusive } },
        ],
      },
      select: {
        id: true,
        fullName: true,
        dateOfBirth: true,
        gender: true,
        aadhaarLast4: true,
        vehicleType: true,
        vehicleNumber: true,
        approvedAt: true,
        exitedAt: true,
        govRegisteredAt: true,
        user: { select: { phone: true } },
        homeZone: { select: { name: true } },
      },
    });

    const riders: GigRegistryRider[] = rows.map((row) => ({
      id: row.id,
      fullName: row.fullName,
      dateOfBirth: row.dateOfBirth,
      gender: row.gender,
      phone: row.user.phone,
      aadhaarLast4: row.aadhaarLast4,
      vehicleType: row.vehicleType,
      vehicleNumber: row.vehicleNumber,
      zoneName: row.homeZone?.name ?? null,
      approvedAt: row.approvedAt,
      exitedAt: row.exitedAt,
      govRegisteredAt: row.govRegisteredAt,
    }));

    const { csv, rowCount } = buildGigRegistryCsv(riders, range);

    await this.auditLog.log({
      actorId: adminId,
      action: 'riders.gig_registry_export',
      targetType: 'Rider',
      metadata: { from: range.fromDay, to: range.toDay, rowCount },
    });

    return { filename: `homekrafted-gig-registry-${range.fromDay}-to-${range.toDay}.csv`, csv };
  }
}
