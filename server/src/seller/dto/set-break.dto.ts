import { IsISO8601, IsOptional } from 'class-validator';

/** `PUT /seller/break` — the whole break. `{}` (no `until`) ends it. */
export class SetBreakDto {
  /** The day the shop is back, exclusive; up to 90 days ahead (`SellerService.setBreak`). */
  @IsOptional()
  @IsISO8601()
  until?: string;
}
