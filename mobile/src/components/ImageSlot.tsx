/**
 * Every image on every screen, uploaded or not — the RN twin of
 * `components/placeholder/ImageSlot.tsx`.
 *
 * Its contract survives the port unchanged, and the important half is the
 * absence: **with no `src` it draws the labelled hatch placeholder**, and
 * nothing anywhere generates or fabricates a product photograph to fill
 * the gap. The hatch looks like a missing asset because it is one, and
 * that is what gets it fixed.
 *
 * Three props matter and are easy to forget, same as on the web:
 *
 * * **`alt`** is the real description, not a filename. `alt=""` is correct
 *   only when the name is already the next thing on screen (a storefront
 *   banner, a category tile), and it maps to `accessible={false}` rather
 *   than an empty label — an unlabelled image announced as "image" is
 *   worse than one skipped.
 * * **`width`** is the rendered slot in points, and it decides the
 *   optimizer's `w`. Getting it wrong is 296 KB where 6 KB would do.
 * * **`quality`** is 75 unless the photo is behind a scrim, where 50 reads
 *   the same for half the bytes. Only those two exist; `q=80` is a 400.
 *
 * **On failure it drops to the raw file, not to the hatch.** The optimizer
 * lives in the Next app, which is a different process from the API — so
 * "Next is down and the API is up" is a real state in which every image
 * on a working screen would otherwise vanish. A heavier photo beats a
 * placeholder that says there is no photo.
 */
import { useState } from "react";
import {
  Image,
  StyleSheet,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { colors, radius, space } from "@/theme";
import { rawUrl, thumbnailUrl, type NextImageQuality } from "@/images";

import { Text } from "./Text";

export type SlotShape = "rect" | "square" | "circle";

export interface ImageSlotProps {
  src?: string;
  /** The real description. `""` when the name is already the next thing on screen. */
  alt: string;
  /** What the placeholder says when there is no photo — a filename or a slot name. */
  label?: string;
  /** The rendered slot width in points. Decides the optimizer's `w`. */
  width: number;
  /** CSS-style aspect ratio, e.g. 1 for square, 4 / 5 for a portrait card. */
  ratio?: number;
  shape?: SlotShape;
  quality?: NextImageQuality;
  /**
   * `ImageStyle`, not `ViewStyle` — React Native narrows `overflow` on an
   * image (no `scroll`), so the two are not interchangeable and the
   * shared shape below is typed to what both accept.
   */
  style?: StyleProp<ImageStyle>;
}

export function ImageSlot({
  src,
  alt,
  label,
  width,
  ratio = 1,
  shape = "rect",
  quality = 75,
  style,
}: ImageSlotProps) {
  const [failed, setFailed] = useState(false);

  const shapeStyle: Pick<ViewStyle & ImageStyle, "width" | "aspectRatio" | "borderRadius"> = {
    width,
    aspectRatio: shape === "circle" || shape === "square" ? 1 : ratio,
    borderRadius: shape === "circle" ? width / 2 : radius.rMd,
  };

  if (!src) {
    return (
      <View style={[styles.hatch, shapeStyle, style as StyleProp<ViewStyle>]}>
        {label ? (
          <Text variant="small" color="muted" numberOfLines={2} style={styles.hatchLabel}>
            {label}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <Image
      source={{ uri: failed ? rawUrl(src) : thumbnailUrl(src, { width, quality }) }}
      onError={() => setFailed(true)}
      accessible={alt !== ""}
      accessibilityRole="image"
      accessibilityLabel={alt === "" ? undefined : alt}
      style={[styles.image, shapeStyle, style]}
    />
  );
}

const styles = StyleSheet.create({
  image: { backgroundColor: colors.surface3 },
  hatch: {
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    padding: space.s2,
  },
  hatchLabel: { textAlign: "center" },
});
