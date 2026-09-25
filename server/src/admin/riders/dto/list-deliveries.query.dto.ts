import { DeliveryJobStatus } from '@prisma/client';
import { IsEnum, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { DELIVERY_GROUPS, DeliveryGroup } from '../delivery-groups';

/**
 * `GET /admin/deliveries?status&group&page`.
 *
 * `group` is the four-tab view (`delivery-groups.ts`) and **wins over
 * `status`** when both are sent: a tab is a set of statuses, so a request
 * for a tab and one status is asking for the tab.
 */
export class ListDeliveriesQueryDto {
  @IsOptional() @IsEnum(DeliveryJobStatus) status?: DeliveryJobStatus;
  @IsOptional() @IsIn(DELIVERY_GROUPS) group?: DeliveryGroup;
  @IsOptional() @IsInt() @Min(1) page?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) pageSize?: number;
}
