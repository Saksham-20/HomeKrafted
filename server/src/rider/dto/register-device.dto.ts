import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/**
 * A registration token as FCM issues it: 20 to 512 printable ASCII characters,
 * no whitespace. Real ones are around 160 characters of `[A-Za-z0-9_:-]`; the
 * bound is looser on purpose (the app hands over whatever Firebase gave it, and a
 * tighter rule here is a way to refuse a valid device after a Firebase change).
 */
export const FCM_TOKEN_PATTERN = /^[\x21-\x7E]{20,512}$/;

/**
 * The sentence for a bad token. **It never echoes the value**: a token is a
 * credential-shaped identifier, and a validation message is copied into logs,
 * error reports and the client's own screen.
 */
export const FCM_TOKEN_MESSAGE = 'token must be 20 to 512 printable characters with no spaces — send the registration token Firebase gave the app, unchanged.';

/**
 * The token exactly as it arrived. The global pipe runs with `enableImplicitConversion`, which would
 * quietly turn a JSON number into the string of its digits — 20 of them are a "valid" token. A token
 * is opaque text from Firebase, so anything that was not a string on the wire is refused.
 */
export const RAW_TOKEN = ({ obj }: { obj: Record<string, unknown> }): unknown => obj.token;

/** The closed set of platforms — checked here, not an enum, so a second one is a code change and not a migration. */
export const DEVICE_PLATFORMS = ['android'] as const;

/**
 * `PUT /rider/me/device` — register (or refresh) this phone's push token.
 * Whitelisted and `forbidNonWhitelisted`, like every DTO here, so a field the app
 * invents is a 400 and not a silent strip.
 */
export class RegisterDeviceDto {
  @Transform(RAW_TOKEN)
  @Matches(FCM_TOKEN_PATTERN, { message: FCM_TOKEN_MESSAGE })
  token!: string;

  @IsIn(DEVICE_PLATFORMS, { message: `platform must be one of: ${DEVICE_PLATFORMS.join(', ')}.` })
  platform!: (typeof DEVICE_PLATFORMS)[number];

  /** The app's own version string, for the rider's own export and for telling a stale build from a current one. Optional: an app that does not send it is not refused. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(32, { message: 'appVersion must be 32 characters or fewer.' })
  appVersion?: string;
}
