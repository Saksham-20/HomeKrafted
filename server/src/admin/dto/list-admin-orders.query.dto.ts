import { OrderStatus } from '@prisma/client';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import { BooleanField } from '../../common/decorators/boolean-field.decorator';
import { AdminOrderType } from '../orders.service';

const TYPES: AdminOrderType[] = ['marketplace', 'laundry', 'snack'];
const ORDER_STATUSES = Object.values(OrderStatus);

/** Query for the unified admin order list — `GET /admin/orders`. */
export class ListAdminOrdersQueryDto {
  @IsOptional()
  @IsIn(TYPES, { message: `type must be one of ${TYPES.join(', ')}` })
  type?: AdminOrderType;

  /**
   * `true` narrows to orders/bookings still awaiting delivery — every
   * status except the terminal ones per kind (`delivered`/`cancelled`/
   * `returned` for marketplace, `delivered`/`cancelled` for laundry,
   * `delivered` for snacks). See `LIVE_*_STATUSES` in `orders.service.ts`
   * for the exact set. `@BooleanField()`, not a bare `@IsBoolean()` — the
   * M17 lesson (`?live=false` must not become `true`).
   */
  @IsOptional()
  @BooleanField()
  live?: boolean;

  /**
   * One marketplace status, 2026-12-04, in the spelling the list returns
   * (`pending-payment`) — translated here to Prisma's identifier
   * (`pending_payment`). Snack and laundry rows have their own status
   * sets, so naming a marketplace status narrows the list to marketplace
   * orders — a "shipped" filter that also showed every snack order would
   * answer a different question.
   */
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/-/g, '_') : value))
  @IsIn(ORDER_STATUSES, { message: `status must be one of ${ORDER_STATUSES.join(', ')}` })
  status?: OrderStatus;

  /**
   * Matches an order reference, the customer's name, or a HomeKrafter's
   * name — the three things the admin list row shows.
   *
   * Searched **server-side**. It used to be a filter over an
   * already-downloaded list, which worked only because the endpoint
   * returned every order that had ever been placed; the moment that list
   * is a page, a client-side search silently means "search the rows you
   * happen to be looking at" and answers "no orders match" for an order
   * that exists.
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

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
