import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { TrimmedString } from '../../common/decorators/trimmed-string.decorator';

/**
 * What a rider's ticket is about (R4). The closed list the rider app's
 * help screen offers, checked here — not by a database enum — so adding a
 * category is a code change with no migration (`SupportTicket.category` is
 * a plain nullable `TEXT`).
 *
 * `safety_accident` is deliberately a category and **not** a substitute
 * for SOS: a ticket is read on the desk's schedule, and the app says so
 * beside the option.
 */
export const RIDER_SUPPORT_CATEGORIES = [
  'payout',
  'cash_deposit',
  'order_problem',
  'app_problem',
  'safety_accident',
  'account_documents',
  'other',
] as const;

export type RiderSupportCategory = (typeof RIDER_SUPPORT_CATEGORIES)[number];

export class CreateSupportTicketDto {
  @TrimmedString(1, 200)
  subject!: string;

  @IsIn(['chat', 'call', 'email'])
  channel!: 'chat' | 'call' | 'email';

  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @IsString()
  orderRef?: string;

  /**
   * Optional, and **stored only when the caller is a rider** — see
   * `SupportService.create`. A value outside the list is a 400 for anyone
   * (the list is the contract); a well-formed one from a non-rider is
   * accepted and ignored, so a shared client that always sends it does not
   * start failing.
   */
  @IsOptional()
  @IsIn(RIDER_SUPPORT_CATEGORIES)
  category?: RiderSupportCategory;
}
