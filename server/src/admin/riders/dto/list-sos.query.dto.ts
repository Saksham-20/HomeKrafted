import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export const SOS_LIST_STATUSES = ['open', 'acknowledged', 'resolved', 'all'] as const;
export type SosListStatus = (typeof SOS_LIST_STATUSES)[number];

/** `GET /admin/sos?status&page&pageSize`. Default filter is `open` — the portal-kit rule: the queue opens on the filter with work in it. */
export class ListSosQueryDto {
  @IsOptional() @IsIn(SOS_LIST_STATUSES) status?: SosListStatus;
  @IsOptional() @IsInt() @Min(1) page?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) pageSize?: number;
}
