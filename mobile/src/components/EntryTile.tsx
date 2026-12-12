/**
 * The two doors on the home screen — food or gifts — with a photograph
 * behind them.
 *
 * They were two white cards with a heading and a line of grey text, which
 * is a menu rather than an offer: a marketplace's home screen has one job,
 * to make somebody want to open one of the two halves, and a rectangle of
 * type does not do it. The web's landing page is a **split screen of two
 * photographs** for exactly this reason; these are the same two frames,
 * so the app is recognisably the same product rather than a lookalike.
 *
 * Three rules ride on it:
 *
 * **Real photographs only.** `split-food.jpg` and `split-gifts.jpg` are
 * the committed brand assets the web already ships, served through the
 * same optimiser every other image in the app goes through — so a 190pt
 * tile fetches a 190pt image, not a 2000px one. Nothing here is
 * generated, and a missing file falls back to the labelled hatch exactly
 * as everywhere else.
 *
 * **The scrim is solid, not a gradient.** A gradient needs
 * `expo-linear-gradient`, which is a native module and a dev-client
 * rebuild for every developer (see the ledger in `docs/APP.md`), and what
 * it buys here is a softer edge on a 190pt tile. A flat pine wash holds
 * the contrast the type needs and costs nothing.
 *
 * **The type is on-pine, and the focus ring goes gold.** Both are the
 * standing rules for a dark surface: `--hk-on-pine` for copy, and
 * `--hk-focus-ring` gold-bright because pine-on-pine is 1.23:1.
 */
import { Animated, Pressable, StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";
import { usePressScale } from "@/motion";
import { ImageSlot } from "./ImageSlot";
import { Text } from "./Text";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function EntryTile({
  title,
  lead,
  src,
  width,
  onPress,
}: {
  title: string;
  lead: string;
  /** A committed brand photograph under `/images/…`. */
  src: string;
  /** The rendered width in points — the optimiser's `w` comes from it. */
  width: number;
  onPress: () => void;
}) {
  const press = usePressScale();

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      accessibilityRole="link"
      accessibilityLabel={`${title}. ${lead}`}
      style={[styles.tile, { width, transform: [{ scale: press.scale }] }]}
    >
      <ImageSlot
        src={src}
        // The heading is the next thing in the tree and says the same
        // thing; a second reading of it is noise.
        alt=""
        width={width}
        ratio={3 / 4}
        style={styles.photo}
      />
      {/*
        Two flat bands rather than one wash, and rather than a gradient.
        A single even scrim has to be dark enough for the type at the
        foot, which means it is that dark over the photograph too — the
        picture stops being the thing you see first. The second band
        covers the bottom half only, so the top stays open and the copy
        still clears AA. `expo-linear-gradient` would do it in one layer
        and costs a native module and a dev-client rebuild for everybody
        (the ledger in `docs/APP.md`); two views cost nothing.
      */}
      <View style={styles.scrim} pointerEvents="none" />
      <View style={styles.scrimFoot} pointerEvents="none" />
      <View style={styles.body} pointerEvents="none">
        <Text variant="cardTitle" color="onPine">
          {title}
        </Text>
        <Text variant="small" color="onPine" numberOfLines={2}>
          {lead}
        </Text>
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: radius.rLg,
    overflow: "hidden",
    backgroundColor: colors.pineDeep,
  },
  photo: { borderRadius: 0 },
  scrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    // Deep enough at the foot for small type, light at the top so the
    // photograph is still the thing you see first.
    backgroundColor: "rgba(27,51,39,0.28)",
  },
  scrimFoot: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "55%",
    backgroundColor: "rgba(27,51,39,0.5)",
  },
  body: {
    position: "absolute",
    left: space.s3,
    right: space.s3,
    bottom: space.s3,
    gap: 2,
  },
});
