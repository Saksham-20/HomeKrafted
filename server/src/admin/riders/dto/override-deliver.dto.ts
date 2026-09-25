import { IsOptional } from 'class-validator';
import { BooleanField } from '../../../common/decorators/boolean-field.decorator';
import { ReasonDto } from './reason.dto';

/**
 * `POST /admin/deliveries/:id/override-deliver` — the reason (same rules as
 * every other refusal-or-override in this section) and, **on a COD job that
 * has a rider, whether that rider collected the cash.**
 *
 * `cashCollected` is optional on the wire because a prepaid job has no cash
 * to speak of, but the service makes it *required* the moment the job carries
 * a COD amount and a rider: an override is how a code-locked COD job is
 * resolved, and a delivered job with no `cod_collected` row is platform money
 * that nothing tracks (balance stays 0, no deduction at payout, the deletion
 * blocker reads 0). `@BooleanField()` and not `@IsBoolean()` — the M17 rule:
 * a bare validator turns the string `"false"` into `true`, which here would
 * write a ledger row for cash nobody collected.
 */
export class OverrideDeliverDto extends ReasonDto {
  @IsOptional()
  @BooleanField()
  cashCollected?: boolean;
}
