import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminAuditLogService } from '../audit-log.service';
import { ListSosQueryDto } from './dto/list-sos.query.dto';
import { ResolveSosDto } from './dto/resolve-sos.dto';
import { SOS_INCLUDE, mapAdminSos } from './sos.mapper';

const DEFAULT_PAGE_SIZE = 25;

/**
 * The admin SOS queue (R4). `riders` scope, at the controller.
 *
 * Both transitions are one guarded `updateMany where status = from`
 * checked for `count === 1` — the cross-cutting rule
 * (`docs/RIDER-APP.md` §10). Two admins tapping Acknowledge on the same
 * alert both read "open"; only the database decides who won, and the loser
 * is told, with a sentence, who did.
 *
 * Nothing here contacts the rider: the alert's job is to get a person to
 * pick up a phone, and what that person does next is not this table's
 * business. The note is the record.
 */
@Injectable()
export class AdminSosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
  ) {}

  /**
   * One page, plus counts that ignore the filter — the summary is computed
   * from rows independently of `status`, because deriving it from the
   * page in hand made a support queue report "nobody waiting" the moment
   * an admin narrowed it (`AdminSupportService.list`'s own history).
   *
   * **Order: open first, then newest.** "Open first" is a rank, not a sort
   * on the status column (which would put `acknowledged` between them by
   * enum order), so the page's ids come from one raw query and the rows are
   * re-read in that order.
   */
  async list(query: ListSosQueryDto) {
    const status = query.status ?? 'open';
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const where: Prisma.RiderSosEventWhereInput = status === 'all' ? {} : { status };
    const filterSql = status === 'all' ? Prisma.empty : Prisma.sql`WHERE "status" = ${status}::"SosStatus"`;

    const [idRows, total, grouped] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "RiderSosEvent"
        ${filterSql}
        ORDER BY ("status" = 'open') DESC, "createdAt" DESC, "id" DESC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      `,
      this.prisma.riderSosEvent.count({ where }),
      this.prisma.riderSosEvent.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const ids = idRows.map((r) => r.id);
    const rows = ids.length
      ? await this.prisma.riderSosEvent.findMany({ where: { id: { in: ids } }, include: SOS_INCLUDE })
      : [];
    const byId = new Map(rows.map((row) => [row.id, row]));
    const ordered = ids.map((id) => byId.get(id)).filter((row): row is (typeof rows)[number] => Boolean(row));

    const count = (s: 'open' | 'acknowledged' | 'resolved') => grouped.find((g) => g.status === s)?._count._all ?? 0;

    return {
      items: ordered.map(mapAdminSos),
      total,
      page,
      pageSize,
      summary: { open: count('open'), acknowledged: count('acknowledged'), resolved: count('resolved') },
    };
  }

  async acknowledge(adminId: string, id: string) {
    const result = await this.prisma.riderSosEvent.updateMany({
      where: { id, status: 'open' },
      data: { status: 'acknowledged', acknowledgedAt: new Date(), acknowledgedById: adminId },
    });
    if (result.count !== 1) throw await this.refusal(id, 'acknowledge');

    const row = await this.get(id);
    await this.auditLog.log({
      actorId: adminId,
      action: 'sos.acknowledge',
      targetType: 'RiderSosEvent',
      targetId: id,
      metadata: { riderId: row.rider.id },
    });
    return row;
  }

  async resolve(adminId: string, id: string, dto: ResolveSosDto) {
    const result = await this.prisma.riderSosEvent.updateMany({
      where: { id, status: { in: ['open', 'acknowledged'] } },
      data: { status: 'resolved', resolvedAt: new Date(), resolvedById: adminId, note: dto.note },
    });
    if (result.count !== 1) throw await this.refusal(id, 'resolve');

    const row = await this.get(id);
    await this.auditLog.log({
      actorId: adminId,
      action: 'sos.resolve',
      targetType: 'RiderSosEvent',
      targetId: id,
      metadata: { riderId: row.rider.id, note: dto.note },
    });
    return row;
  }

  private async get(id: string) {
    const row = await this.prisma.riderSosEvent.findUnique({ where: { id }, include: SOS_INCLUDE });
    if (!row) throw new NotFoundException('That SOS alert was not found.');
    return mapAdminSos(row);
  }

  /** Why a guarded transition matched nothing — a missing row is a 404, a row someone else already moved is a 409 that says who. */
  private async refusal(id: string, action: 'acknowledge' | 'resolve'): Promise<Error> {
    const row = await this.prisma.riderSosEvent.findUnique({
      where: { id },
      select: { status: true, acknowledgedBy: { select: { name: true } }, resolvedBy: { select: { name: true } } },
    });
    if (!row) return new NotFoundException('That SOS alert was not found.');

    if (row.status === 'resolved') {
      const by = row.resolvedBy?.name ? ` by ${row.resolvedBy.name}` : '';
      return new ConflictException(`This alert was already resolved${by}. Refresh the queue.`);
    }
    // Only `acknowledge` can reach here with an acknowledged row — `resolve`
    // accepts one — but the guard is the database's, so say it anyway.
    if (row.status === 'acknowledged' && action === 'acknowledge') {
      const by = row.acknowledgedBy?.name ? ` by ${row.acknowledgedBy.name}` : '';
      return new ConflictException(`This alert was already acknowledged${by}. It still needs resolving once it has been dealt with.`);
    }
    return new ConflictException('Somebody else just changed this alert. Refresh the queue and check its status.');
  }
}
