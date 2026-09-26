import { Body, Controller, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RequestUser } from '../common/types/jwt-payload.type';
import { RiderDeviceService } from './rider-device.service';
import { RegisterDeviceDto } from './dto/register-device.dto';
import { UnregisterDeviceDto } from './dto/unregister-device.dto';
import { UserThrottle } from './session-throttle';

/**
 * Thirty registrations-or-removals an hour per rider, **one budget shared by
 * both routes**. The app registers on start and at most about once a day per
 * device, again when Firebase rotates a token, and unregisters on sign-out — a
 * handful a day for a rider with several phones and a shaky signal. Thirty is far
 * more than a person needs and low enough that a loop cannot make the box write a
 * row per call. Env-tunable at import, same shape as the export and deletion
 * budgets, and added to the platform's per-IP limit, never in place of it
 * (`session-throttle.ts`: the per-IP guard runs before authentication, this one
 * after, so it is keyed on the verified user).
 */
const DEVICE_THROTTLE = {
  name: 'rider-device',
  limit: parseInt(process.env.THROTTLE_RIDER_DEVICE_LIMIT ?? '30', 10),
  ttlMs: 60 * 60 * 1000,
};

/**
 * The rider's push registrations (R6a). `@Roles('rider')` at the class and **no
 * status check** — see `RiderDeviceService`. `unregister` is a `POST` and not a
 * `DELETE` because a `DELETE` body is dropped by some clients and the token has to
 * travel in one (the same reason the deletion request is a `POST`); both answer
 * `200`, being state changes and not resource creation.
 */
@Controller('rider/me')
@Roles('rider')
export class RiderDeviceController {
  constructor(private readonly devices: RiderDeviceService) {}

  @HttpCode(HttpStatus.OK)
  @UserThrottle(DEVICE_THROTTLE)
  @Put('device')
  register(@CurrentUser() user: RequestUser, @Body() dto: RegisterDeviceDto) {
    return this.devices.register(user, dto);
  }

  @HttpCode(HttpStatus.OK)
  @UserThrottle(DEVICE_THROTTLE)
  @Post('device/unregister')
  unregister(@CurrentUser() user: RequestUser, @Body() dto: UnregisterDeviceDto) {
    return this.devices.unregister(user, dto);
  }
}
