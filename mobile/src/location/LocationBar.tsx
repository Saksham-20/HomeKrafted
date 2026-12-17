/**
 * "Delivering to Sector 35 · Change" — the control that says a screen is
 * filtered, and the only way back to the question.
 *
 * **Every filtered screen gets one. The web gives it to two of six.**
 * `/shop`, `/snacks`, `/gifts`, `/hamper`, `/search` and `/meal-plans`
 * all read the `hk_loc` cookie server-side and pass `near` to their
 * fetch, so all six are narrowed by the buyer's area — and only `/shop`
 * and `/snacks` render a bar saying so. On the other four the catalogue
 * is quietly smaller than it is, with nothing on screen naming why and no
 * route back to the picker. Porting "the same two" would reproduce four
 * unlabelled filtered screens on a smaller display, so this component is
 * mounted by every browse screen that sends coordinates.
 *
 * **It says something in all three states**, because "we are not
 * filtering" is a fact a shopper needs as much as the other one:
 *
 * * `gps` — "Near you", the fix, labelled with the nearest known area.
 * * `area` — "Delivering to ‹sector›", their own choice.
 * * `none` — "Showing everything · Set your area", which is true and is
 *   an offer. It is never an error and never a nag: the catalogue in
 *   front of them is complete.
 *
 * Nothing here computes a distance. `distanceKm`/`distanceLabel` are
 * server-computed per listing (`GET /products?lat&lng`) and
 * `formatDistanceKm` has no caller in the product — a screen that
 * measured its own would disagree with the card beside it.
 */
import { Pressable, StyleSheet } from "react-native";

import { Text } from "@/components/Text";
import { MapPin } from "@/components/icons";
import { colors, radius, space } from "@/theme";
import { MIN_TAP } from "@/components/Button";

import { useLocation } from "./LocationContext";

export function LocationBar({ onPress }: { onPress: () => void }) {
  const { area, ready, source } = useLocation();

  // Until the stored record has been read, render the row's space and no
  // claim. Guessing "Showing everything" for one frame and then swapping
  // to a sector is the layout shift the web's cookie exists to avoid.
  const label = !ready
    ? " "
    : source === "gps"
      ? area
        ? `Near you · ${area.label}`
        : "Near you"
      : source === "area" && area
        ? `Delivering to ${area.label}`
        : "Showing everything";

  const action = !ready ? "" : source === "none" ? "Set your area" : "Change";

  return (
    <Pressable
      onPress={onPress}
      disabled={!ready}
      accessibilityRole="button"
      accessibilityLabel={
        ready
          ? source === "none"
            ? "Showing every HomeKrafter. Set your area."
            : `${label}. Change your area.`
          : "Loading your area"
      }
      style={({ pressed }) => [styles.bar, pressed ? styles.pressed : null]}
    >
      <MapPin size={16} color={colors.pine} />
      <Text variant="small" color="ink2" numberOfLines={1} style={styles.label}>
        {label}
      </Text>
      {action ? (
        <Text variant="small" color="pine">
          {action}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: MIN_TAP,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s2,
    paddingHorizontal: space.s3,
    borderRadius: radius.rPill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.85 },
  label: { flexShrink: 1, flexGrow: 1 },
});
