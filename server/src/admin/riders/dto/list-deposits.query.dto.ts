import { RiderDepositStatus } from '@prisma/client';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

/** Every status a deposit has, and `all` — the tab that shows the whole history. */
export const DEPOSIT_LIST_STATUSES = [...Object.values(RiderDepositStatus), 'all'] as const;
export type DepositListStatus = (typeof DEPOSIT_LIST_STATUSES)[number];

/**
 * `GET /admin/rider-deposits?status&page`. Default filter is `pending` — the
 * portal-kit rule: the queue opens on the filter with work in it. `all` is a
 * value of its own rather than "no status", so leaving the parameter out
 * keeps meaning "the queue".
 */
export class ListDepositsQueryDto {
  @IsOptional() @IsIn(DEPOSIT_LIST_STATUSES) status?: DepositListStatus;
  @IsOptional() @IsInt() @Min(1) page?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) pageSize?: number;
}
