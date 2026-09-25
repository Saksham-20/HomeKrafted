import { IsOptional } from 'class-validator';

/**
 * `POST /rider/sos` — every field is optional **and none is validated for
 * type or range here**, on purpose.
 *
 * A safety report is never refused over an optional field: a `400` on a
 * malformed coordinate is a rider in trouble reading an error. So the DTO
 * only *declares* the three fields (which is what `whitelist` needs to let
 * them through) and `sanitizeCoords` in `sos.ts` decides, pure and tested,
 * what is usable. `RiderSosService` drops what is not, and the alert goes
 * out without it.
 *
 * The properties are typed `unknown` so nothing in the ValidationPipe's
 * implicit conversion can turn a string into a number and hand
 * `sanitizeCoords` something it would have refused.
 */
export class RaiseSosDto {
  @IsOptional() lat?: unknown;
  @IsOptional() lng?: unknown;
  @IsOptional() jobId?: unknown;
}
