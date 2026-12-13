import { Type } from 'class-transformer';
import { IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BooleanField } from '../../common/decorators/boolean-field.decorator';

/**
 * Platform settings (M16, M5). Every field optional — an admin changing
 * the commission rate shouldn't have to resend the feature flags, and an
 * omitted field means "leave it alone" the way it does everywhere else in
 * this codebase.
 *
 * Ranges are enforced again in `AdminSettingsService.update`, because a
 * take rate over 100% or a negative one is a typo rather than a setting
 * and that boundary should not depend on which door the value came in
 * through.
 */
export class UpdateSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  commissionPct?: number;

  /**
   * GST the platform charges on its commission fee (2026-09-02) — rides
   * on the fee, applied only while `commissionEnabled` is on.
   */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  commissionGstPct?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  defaultDeliveryRadiusKm?: number;

  /**
   * Whether payouts deduct the rate above (M37). `@BooleanField()` — the
   * M17 rule: a bare `@IsBoolean()` under `enableImplicitConversion`
   * reads the string "false" as true, which on a money switch is the
   * worst possible coercion.
   */
  @IsOptional()
  @BooleanField()
  commissionEnabled?: boolean;

  /** Flat delivery fee per order, ₹. 0 = free delivery. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  deliveryFee?: number;

  /** Orders at or above this subtotal deliver free, ₹. 0 = no free-delivery offer. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100000)
  freeDeliveryThreshold?: number;

  /** Same-day express fee for a scheduled-delivery basket, ₹. 0 = express not offered. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  expressDeliveryFee?: number;

  /** Gift wrap, ₹ per item; the maker's money. 0 = gift wrap not offered. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  giftWrapFee?: number;

  /**
   * The home page's words (2026-12-13). The whole set each time — a field
   * left out goes back to the default. Shape and limits are checked by
   * `common/home-content.ts#sanitiseHomeContent`, which also refuses any
   * link that is not a path on this site.
   */
  @IsOptional()
  @IsObject()
  homeContent?: Record<string, unknown>;

  /**
   * "Maker of the week" (2026-12-13): `{ vendorId, blurb, weekOf }`, or `{}`
   * to clear. Checked by `common/maker-of-week.ts#sanitiseMakerOfTheWeek`;
   * the vendor must exist.
   */
  @IsOptional()
  @IsObject()
  makerOfTheWeek?: Record<string, unknown>;

  /** Off = homemade food is "coming soon": browsable, not buyable (`common/food-orders.ts`). */
  @IsOptional()
  @BooleanField()
  foodOrdersOpen?: boolean;

  /**
   * Comma-separated pincode prefixes Homekrafted currently delivers to —
   * `"160,1401,1403,1341,1346"` is the Chandigarh tricity (M36).
   *
   * Shape is checked in the service rather than by a `@Matches` here, so
   * the message can name the prefix that is wrong. Length capped at a
   * generous 2000: this is a few dozen prefixes even for a national
   * footprint, and an unbounded string on a settings row is a free write
   * amplification.
   */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  servicedPincodePrefixes?: string;

  /**
   * When a delivery date's menu closes, IST, the evening before (M37).
   * Shape (`HH:MM`) is checked in the service so the message can say
   * "like 20:00" rather than reporting a failed regex.
   */
  @IsOptional()
  @IsString()
  @MaxLength(5)
  menuLockTime?: string;

  /**
   * The rider app's support number (R4) — E.164, or blank to remove it. The
   * field is named like the `PlatformSetting` row it writes. Shape is
   * checked in the service so the refusal can say what a good one looks
   * like; the cap only stops an unbounded string reaching a settings row.
   */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  'rider.supportPhone'?: string;

  /** The rider app's emergency number — E.164, or blank for the default (112). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  'rider.emergencyPhone'?: string;

  /** The company UPI id riders deposit cash to — `name@bank`, or blank to remove it. */
  @IsOptional()
  @IsString()
  @MaxLength(320)
  'rider.companyUpiId'?: string;
}
