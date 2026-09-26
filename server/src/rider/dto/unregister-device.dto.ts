import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';
import { FCM_TOKEN_MESSAGE, FCM_TOKEN_PATTERN, RAW_TOKEN } from './register-device.dto';

/**
 * `POST /rider/me/device/unregister` — the app's sign-out. The same token rule as
 * registering, deliberately: a body that is not a token at all is a bug in the
 * caller and gets the same sentence, while a well-formed token nobody registered
 * (or somebody else's) is a quiet `{ removed: false }`.
 */
export class UnregisterDeviceDto {
  @Transform(RAW_TOKEN)
  @Matches(FCM_TOKEN_PATTERN, { message: FCM_TOKEN_MESSAGE })
  token!: string;
}
