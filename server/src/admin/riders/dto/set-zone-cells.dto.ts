import { ArrayMaxSize, IsArray } from 'class-validator';

/**
 * `PUT /admin/riders/zones/:id/cells` — a **full replacement**: the array is the
 * zone's whole cell set (order irrelevant, duplicates ignored), all or nothing.
 *
 * `unknown[]` on purpose. Each entry is checked in the service against
 * `isZoneCell` (a real H3 res-7 id) so a number, an object or a stray string is
 * one sentence that echoes nothing back, rather than a per-index class-validator
 * message quoting whatever was sent. `ArrayMaxSize` here is only the body-size
 * bound (a copy-paste of the wrong list); the 250-cell rule is enforced on the
 * de-duplicated set, with the same sentence.
 */
export class SetZoneCellsDto {
  @IsArray({ message: 'Send the zone’s cells as a list.' })
  @ArrayMaxSize(1000, { message: 'A zone can hold at most 250 cells.' })
  cells!: unknown[];
}
