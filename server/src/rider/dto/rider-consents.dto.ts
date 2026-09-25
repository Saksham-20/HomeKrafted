import { IsOptional, IsString, MaxLength } from 'class-validator';
import { BooleanField } from '../../common/decorators/boolean-field.decorator';

/**
 * `POST /rider/me/consents` — §2.1 step 2's four separate, timestamped
 * checkboxes. Each is independent and optional in the request, because
 * the onboarding screen presents them as four checkboxes that can be
 * ticked in any order, not one combined "I agree" — a rider who accepts
 * the Rider Agreement today and comes back tomorrow for the background-
 * verification consent must not have to resend the first two.
 *
 * `agreementVersion`/`privacyVersion` double as the accept: sending a
 * version **is** accepting it, which is why there is no separate
 * `agreement: true` boolean next to it. Since R4 both are pinned to the
 * current `RIDER_AGREEMENT_VERSION`/`RIDER_PRIVACY_VERSION`
 * (`legal-versions.ts`): the service answers 400, with a sentence, for any
 * other string, so an acceptance can only ever record a published text.
 * `GET /rider/legal` is where an app learns what the current values are.
 */
export class RiderConsentsDto {
  @IsOptional() @IsString() @MaxLength(20) agreementVersion?: string;
  @IsOptional() @IsString() @MaxLength(20) privacyVersion?: string;
  @IsOptional() @BooleanField() location?: boolean;
  @IsOptional() @BooleanField() bgv?: boolean;
}
