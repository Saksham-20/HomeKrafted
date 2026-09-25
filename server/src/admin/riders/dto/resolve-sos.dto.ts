import { TrimmedString } from '../../../common/decorators/trimmed-string.decorator';

/**
 * `POST /admin/sos/:id/resolve` — the closing note is **required**: what
 * happened and what was done is the only record a safety event leaves, and
 * "resolved" with nothing beside it is a queue being emptied, not an
 * emergency being handled.
 */
export class ResolveSosDto {
  @TrimmedString(1, 1000)
  note!: string;
}
