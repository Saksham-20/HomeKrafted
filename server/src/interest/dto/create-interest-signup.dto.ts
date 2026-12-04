import { InterestTopic } from '@prisma/client';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { NormalizedEmail } from '../../common/decorators/normalized-email.decorator';
import { TrimmedString } from '../../common/decorators/trimmed-string.decorator';

export const INTEREST_TOPICS: InterestTopic[] = ['app', 'salt_magic', 'home_services', 'franchise'];

/**
 * `POST /interest-signups` (2026-11-29) — a hand raised for something not on
 * sale yet. Public and unauthenticated, so every field is bounded; at least
 * one of `email`/`phone` is required (`InterestService.create` says which
 * is missing in words, not as a decorator message).
 */
export class CreateInterestSignupDto {
  @IsIn(INTEREST_TOPICS)
  topic!: InterestTopic;

  @IsOptional()
  @TrimmedString(1, 120)
  name?: string;

  @IsOptional()
  @NormalizedEmail()
  @MaxLength(200)
  email?: string;

  /** Digits, spaces, `+` and `-` only — it is dialled by a person, never parsed. */
  @IsOptional()
  @IsString()
  @Matches(/^[+\d][\d\s-]{6,19}$/, { message: 'Enter a phone number with 7 to 20 digits' })
  phone?: string;

  @IsOptional()
  @TrimmedString(1, 80)
  city?: string;

  /** Franchise enquiries say what they have in mind; the waitlists send none. */
  @IsOptional()
  @TrimmedString(1, 1000)
  message?: string;
}

export class ListInterestSignupsQueryDto {
  @IsOptional()
  @IsIn(INTEREST_TOPICS)
  topic?: InterestTopic;

  /** Matches name, email, phone or city — in SQL, because the list is capped (2026-12-04). */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;
}
