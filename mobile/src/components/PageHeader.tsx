/**
 * The top of a screen, in one shape.
 *
 * Twelve screens hand-rolled the same three elements — an `Eyebrow`, an
 * `h1`, and a muted line under it — and a screen that skipped one skipped
 * it by accident rather than by decision. One component means the rhythm
 * is a rule instead of a habit, and a change to the rule is one edit.
 *
 * **The eyebrow names the section, the title names the screen.** That is
 * the pair that makes a pushed screen legible without a native header
 * bar: "Account / Wishlist" says where you are and what this is, which is
 * the job a breadcrumb does on the web. Mono, spaced, small — receipt
 * type, the brand's own device (see `DESIGN.md`), and it is
 * `--hk-gold-text-sm` rather than gold, because gold never carries words.
 *
 * **`lead` is one sentence, and it says what the screen is for**, not
 * what it contains. A count belongs in `meta`, which is where a number
 * can change without rewriting a sentence.
 *
 * **`trailing` is for a status, not an action.** An action at the top of a
 * scroll view is out of reach of a thumb; the screens put theirs at the
 * bottom or in a docked bar.
 */
import { StyleSheet, View } from "react-native";

import { space } from "@/theme";
import { Eyebrow } from "./Eyebrow";
import { Text } from "./Text";

export interface PageHeaderProps {
  /** The section this screen belongs to — "Account", "Orders", a date. */
  eyebrow?: string;
  title: string;
  /** One sentence on what this screen is for. */
  lead?: string;
  /** A count or a figure. Rendered under the lead, muted. */
  meta?: string;
  /** A badge or pill describing state. Not a control. */
  trailing?: React.ReactNode;
}

export function PageHeader({ eyebrow, title, lead, meta, trailing }: PageHeaderProps) {
  return (
    <View style={styles.header}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      {/*
        `accessibilityRole="header"` is what lets a screen reader jump
        between screens' titles the way a sighted reader skims them. It
        was on none of the twelve.
      */}
      <Text variant="h1" accessibilityRole="header">
        {title}
      </Text>
      {lead ? (
        <Text variant="body" color="muted">
          {lead}
        </Text>
      ) : null}
      {meta ? (
        <Text variant="small" color="muted">
          {meta}
        </Text>
      ) : null}
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: space.s2, paddingBottom: space.s2 },
});
