import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * `POST /admin/deliveries` — manual despatch of one kitchen's parcel of one
 * order.
 *
 * **Name the order one way: `orderNumber` (what the buyer and the kitchen
 * both call it — "HK2042") or `orderId` (the internal id).** An operator
 * has the first in front of them and never the second, which is why the
 * screen asked for a database id nobody could give it. Neither, or both, is
 * a 400 — two spellings that might name two orders is not a guess to make
 * on somebody's behalf.
 *
 * `vendorId` may be left out when the order has exactly one kitchen; with
 * several it must say which parcel (`AdminDeliveriesService.create`).
 */
export class CreateDeliveryDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  orderId?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  orderNumber?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  vendorId?: string;
}
