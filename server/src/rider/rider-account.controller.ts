import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RequestUser } from '../common/types/jwt-payload.type';
import { RiderDeletionService } from './rider-deletion.service';
import { RiderExportService } from './rider-export.service';
import { RequestDeletionDto } from './dto/request-deletion.dto';
import { UserThrottle } from './session-throttle';

/** Three exports an hour per rider — a rider needs one, and a scripted loop should not be able to make the box serialise a career of jobs on repeat. Env-tunable at import, same shape as `REVIEWS_THROTTLE`. Added to the platform's per-IP limit, never in place of it (`session-throttle.ts`). */
const EXPORT_THROTTLE = {
  name: 'rider-export',
  limit: parseInt(process.env.THROTTLE_RIDER_EXPORT_LIMIT ?? '3', 10),
  ttlMs: 60 * 60 * 1000,
};

/**
 * Six asks-or-cancels an hour per rider, **one budget shared by both
 * routes**. Every ask that is not already standing tells every admin who
 * holds `riders`, so asking and cancelling in a loop was a way to page the
 * whole team; the idempotent repeat costs a call too, which is fine — six is
 * far more than a person needs in an hour.
 */
const DELETION_THROTTLE = {
  name: 'rider-deletion',
  limit: parseInt(process.env.THROTTLE_RIDER_DELETION_LIMIT ?? '6', 10),
  ttlMs: 60 * 60 * 1000,
};

/**
 * The rider's data rights (R4): ask to close the account, take the ask
 * back, and download what we hold. `@Roles('rider')` at the class and **no
 * status check** — a rejected or deactivated rider keeps these rights.
 */
@Controller('rider/me')
@Roles('rider')
export class RiderAccountController {
  constructor(
    private readonly deletion: RiderDeletionService,
    private readonly exporter: RiderExportService,
  ) {}

  /** State changes, not resource creation — `200`, same as `POST /rider/me/submit`. */
  @HttpCode(HttpStatus.OK)
  @UserThrottle(DELETION_THROTTLE)
  @Post('deletion-request')
  requestDeletion(@CurrentUser() user: RequestUser, @Body() dto: RequestDeletionDto) {
    return this.deletion.request(user, dto);
  }

  @HttpCode(HttpStatus.OK)
  @UserThrottle(DELETION_THROTTLE)
  @Post('deletion-request/cancel')
  cancelDeletion(@CurrentUser() user: RequestUser) {
    return this.deletion.cancel(user);
  }

  /** `no-store`: an export carries a person's bank and identity details, and no proxy or disk cache should keep a copy. */
  @Get('export')
  @Header('Cache-Control', 'no-store')
  @UserThrottle(EXPORT_THROTTLE)
  export(@CurrentUser() user: RequestUser) {
    return this.exporter.build(user);
  }
}
