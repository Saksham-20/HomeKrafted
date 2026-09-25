import { Body, Controller, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RequestUser } from '../common/types/jwt-payload.type';
import { RiderSosService } from './rider-sos.service';
import { RaiseSosDto } from './dto/raise-sos.dto';
import { UserThrottle } from './session-throttle';

/**
 * Five presses a minute per rider, **on top of** the platform's per-IP
 * limit (`session-throttle.ts` says why it is added rather than swapped in).
 * Env-tunable at import, the same shape as `REVIEWS_THROTTLE`, so the e2e
 * suite can raise it without weakening production's default (it does not
 * need to: every test uses a fresh rider, and the limit is per rider).
 */
const SOS_THROTTLE = {
  name: 'rider-sos',
  limit: parseInt(process.env.THROTTLE_SOS_LIMIT ?? '5', 10),
  ttlMs: 60_000,
};

/**
 * `POST /rider/sos` (R4). `@Roles('rider')` at the class and nothing
 * narrower — **any `RiderStatus`**, an applicant or a suspended rider
 * included; a safety route never answers "you are not approved yet".
 */
@Controller('rider')
@Roles('rider')
export class RiderSosController {
  constructor(private readonly sos: RiderSosService) {}

  @UserThrottle(SOS_THROTTLE)
  @Post('sos')
  raise(@CurrentUser() user: RequestUser, @Body() dto: RaiseSosDto) {
    return this.sos.raise(user, dto);
  }
}
