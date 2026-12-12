import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const REVIEW_FILTERS = ['flagged', 'hidden'] as const;
export type AdminReviewFilter = (typeof REVIEW_FILTERS)[number];

/** Query for `GET /admin/catalog/reviews` — one page of the moderation list (M37). */
export class ListAdminReviewsQueryDto {
  /**
   * `flagged` or `hidden`, applied in SQL (2026-12-04). The screen used to
   * filter the 50 rows it had loaded, so "Flagged" on page one said nothing
   * about the flagged review on page two.
   */
  @IsOptional()
  @IsIn(REVIEW_FILTERS, { message: `status must be one of ${REVIEW_FILTERS.join(', ')}` })
  status?: AdminReviewFilter;

  /** Matches the reviewer's name, the headline or the text. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  /** Exactly this many stars — how a moderator finds the one-star reviews. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
