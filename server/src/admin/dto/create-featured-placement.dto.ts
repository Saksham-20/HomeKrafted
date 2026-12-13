import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Longest single paid placement — a quarter; a longer deal is renewed, not pre-sold. */
export const MAX_PLACEMENT_DAYS = 90;

/**
 * `POST /admin/catalog/placements` — record that a HomeKrafter paid for one
 * listing to be featured for `days`, starting now. The payment happens off
 * the site (UPI, bank); this is the record and the switch.
 */
export class CreateFeaturedPlacementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  productId!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_PLACEMENT_DAYS, { message: `A placement runs for at most ${MAX_PLACEMENT_DAYS} days` })
  days!: number;

  /** Rupees received, GST included. 0 records a free trial. */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
