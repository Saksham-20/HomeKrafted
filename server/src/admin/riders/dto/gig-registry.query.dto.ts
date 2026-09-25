import { IsOptional } from 'class-validator';

/**
 * `GET /admin/riders/export/gig-registry?from&to`. Both are validated as
 * real `YYYY-MM-DD` dates by `parseRegistryRange` (pure, tested) so the
 * refusal is one sentence saying what to send; the DTO only declares them
 * so `whitelist` lets them through.
 */
export class GigRegistryQueryDto {
  @IsOptional() from?: unknown;
  @IsOptional() to?: unknown;
}
