/**
 * Nothing here — and what to do about it.
 *
 * **Mandatory on both sides of the kit**, which is a change from the web
 * rather than a port of it. `EmptyState` is adopted in 25 files there and
 * exactly one is a consumer route; every other buyer screen hand-rolls its
 * own markup, and three of the most probable screens in an app are a
 * single bare sentence — a storefront with no listings ("No products
 * listed yet."), the wallet ledger, and `/account/reviews`. The storefront
 * one matters most: a kitchen card is the food tab's primary object, and
 * sixteen live listings sit at `stock: 0` (DS-8).
 *
 * **The copy names the next action.** "Nothing here yet" on its own is a
 * dead end — the same reason the browse empty state offers the area picker
 * instead of an apology, because location is never a gate and an empty
 * page cannot be told apart from a broken site.
 *
 * **The mark is decoration and is hidden from assistive tech.** An empty
 * screen is a wall of canvas with three lines floating in the middle of
 * it; a muted 40pt line icon in a tinted disc gives the block something
 * to sit on and reads at a glance as "nothing here" rather than as a
 * paragraph. It is never the only thing saying so — the title is.
 *
 * **A second action is allowed and a third is not.** A dead end needs a
 * door; two doors is a choice (food or gifts) and three is a menu, which
 * is the screen somebody was trying to leave.
 *
 * This is deliberately **not** where a failed read goes. That is a
 * `Notice` with Try again; rendering an empty state over data we simply
 * could not fetch is the web bug this kit exists to not repeat.
 */
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { colors, radius, space } from "@/theme";

import { Button } from "./Button";
import { Text } from "./Text";

export interface EmptyStateAction {
  label: string;
  onPress: () => void;
}

export interface EmptyStateProps {
  title: string;
  /** What they can do next. Required — an empty state with no way forward is a dead end. */
  body: string;
  action?: EmptyStateAction;
  /** One more door, at most. See the header. */
  secondaryAction?: EmptyStateAction;
  /** A line icon, drawn in a tinted disc. Decoration — the title is the message. */
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function EmptyState({
  title,
  body,
  action,
  secondaryAction,
  icon,
  style,
}: EmptyStateProps) {
  return (
    <View style={[styles.base, style]}>
      {icon ? (
        <View
          style={styles.mark}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {icon}
        </View>
      ) : null}
      <Text variant="h3">{title}</Text>
      <Text variant="body" color="muted" style={styles.body}>
        {body}
      </Text>
      {action || secondaryAction ? (
        <View style={styles.actions}>
          {action ? (
            <Button variant="secondary" onPress={action.onPress}>
              {action.label}
            </Button>
          ) : null}
          {secondaryAction ? (
            <Button variant="secondary" onPress={secondaryAction.onPress}>
              {secondaryAction.label}
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: "center",
    gap: space.s3,
    paddingVertical: space.s8,
    paddingHorizontal: space.s5,
  },
  body: { textAlign: "center", maxWidth: 420 },
  mark: {
    width: 72,
    height: 72,
    borderRadius: radius.rPill,
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: { flexDirection: "row", gap: space.s2, flexWrap: "wrap", justifyContent: "center" },
});
