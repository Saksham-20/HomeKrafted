/**
 * Who cooked this — and the one component allowed to answer it.
 *
 * **Nothing reads `Vendor.avatarSrc` directly.** Ten seeded storefronts
 * once pointed at one file, so two different kitchens rendered under the
 * same stock photograph of the same woman — on a platform whose whole
 * pitch is that a real person made this. M28 stopped the seeds writing it;
 * the rows written before that day still hold it and nothing has cleared
 * the column, so `ownAvatarSrc` filters them back to "no picture".
 *
 * That import is the point of this file existing at all: it is the RN side
 * of the rule `client/lib/vendor-avatar.spec.ts` enforces, and the app's
 * own scan (`test/avatar-reads.spec.ts`) keeps the same allowlist shape —
 * a registry with a reason per entry, so a rename fails the build instead
 * of silently widening it.
 *
 * **A kitchen with neither a photo nor a chosen character gets the hatch**,
 * not an assigned face. M38b drew one of ten line-art faces from a hash of
 * the slug; against a real choice an assigned face is the wrong trade
 * twice over — an invention on a page claiming a real person made this,
 * and it hid the gap from the only people who can close it.
 */
import { ownAvatarSrc } from "@shared/maker-portrait";
import type { Vendor } from "@shared/types";

import { ImageSlot } from "./ImageSlot";

export interface MakerPortraitProps {
  /**
   * The **whole vendor**, not its `avatarSrc`.
   *
   * That is the difference between one file naming the column and every
   * card naming it: a `avatarSrc` prop reads as harmless and makes every
   * caller a reader, which `test/avatar-reads.spec.ts` then has to
   * allowlist one by one until the rule means nothing. It caught exactly
   * that here — `KitchenCard` passing `vendor.avatarSrc` through — and
   * the fix was the API, not the allowlist.
   */
  vendor: Pick<Vendor, "name" | "avatarSrc">;
  size?: number;
}

export function MakerPortrait({ vendor, size = 44 }: MakerPortraitProps) {
  const name = vendor.name;
  return (
    <ImageSlot
      src={ownAvatarSrc(vendor.avatarSrc)}
      alt={name}
      label={name}
      width={size}
      shape="circle"
      // A 44pt disc on a 3x screen needs 132px, which snaps to 256 — the
      // smallest width Next will serve above it.
      quality={75}
    />
  );
}
