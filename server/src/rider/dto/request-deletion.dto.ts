import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * `POST /rider/me/deletion-request`. The reason is optional — nobody should
 * have to justify leaving — and is **passed on to the admins who will act
 * on it, not stored on the rider**: nothing on the account reads it, and a
 * column with no reader is how a sensitive free-text field ends up kept for
 * years for no purpose (the privacy policy's retention promise).
 */
export class RequestDeletionDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
