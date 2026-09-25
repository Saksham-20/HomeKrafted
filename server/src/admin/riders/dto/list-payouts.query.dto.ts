import { RiderPayoutStatus } from '@prisma/client';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

/** Every status a payout has, and `all` — the tab that shows the whole history. */
export const PAYOUT_LIST_STATUSES = [...Object.values(RiderPayoutStatus), 'all'] as const;
export type PayoutListStatus = (typeof PAYOUT_LIST_STATUSES)[number];

/**
 * `GET /admin/rider-payouts?status&page`. Default filter is `pending` — same
 * portal-kit rule as the deposit queue (the one with work in it). `all` is
 * the whole history, and it is a value of its own rather than "no status"
 * so that leaving the parameter out keeps meaning "the queue".
 */
export class ListPayoutsQueryDto {
  @IsOptional() @IsIn(PAYOUT_LIST_STATUSES) status?: PayoutListStatus;
  @IsOptional() @IsInt() @Min(1) page?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) pageSize?: number;
}
