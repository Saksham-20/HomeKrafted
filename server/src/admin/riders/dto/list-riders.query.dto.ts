import { RiderStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { BooleanField } from '../../../common/decorators/boolean-field.decorator';

/** Every status a rider has, and `all` — the view that is not narrowed by status at all. */
export const RIDER_LIST_STATUSES = [...Object.values(RiderStatus), 'all'] as const;
export type RiderListStatus = (typeof RIDER_LIST_STATUSES)[number];

/**
 * `GET /admin/riders?status&zoneId&deletionRequested&q&page`. Default filter
 * is `under_review` — see `AdminRidersService.list`.
 *
 * `deletionRequested=true` narrows to riders who asked to close their
 * account (R4). With no explicit `status` it also drops the `under_review`
 * default: a deletion request comes from a rider who was approved long ago,
 * and defaulting to the review queue would answer "nobody" to the question
 * being asked.
 *
 * `q` is a search box (2–80 characters after trimming; a blank one is the
 * same as none). It matches the rider's name, phone or the start of their
 * id, and — like a deletion request — **a search with no explicit status
 * looks at every status**: the default is for browsing, and a support call
 * about somebody who is already approved must not answer "no such rider"
 * because of a filter nobody chose.
 *
 * `status=all` is every status, spelled out, for the view that lists the
 * whole fleet.
 */
export class ListRidersQueryDto {
  @IsOptional() @IsIn(RIDER_LIST_STATUSES) status?: RiderListStatus;
  @IsOptional() @IsString() zoneId?: string;
  @IsOptional() @BooleanField() deletionRequested?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? undefined : trimmed;
  })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  q?: string;

  @IsOptional() @IsInt() @Min(1) page?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) pageSize?: number;
}
