import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/**
 * Paging for `GET /admin/payouts`.
 *
 * `status` is declared here even though the controller reads it through
 * its own `@Query('status')` and validates it against `PayoutStatus`: the
 * global pipe runs with `forbidNonWhitelisted`, so a DTO on a `@Query()`
 * validates **every** key in the query string, and omitting `status` would
 * make filtering the queue return 400.
 */
export class ListAdminPayoutsQueryDto {
  /** Matches the HomeKrafter's shop or kitchen name, their email or phone, or the bank reference — searched in SQL, not over the page (2026-12-04). */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  status?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
