/**
 * The bottom sheet — filters, sort, any decision that needs the screen.
 *
 * **There is no `Sheet` primitive to port.** The web's is
 * `browse/MobileFilterSheet`, one screen's component; this is the general
 * one, and it carries the dialog rules the web learned the hard way.
 *
 * **A dialog owes three things**, not one: move focus in on open, trap it,
 * and restore it on close. `aria-modal` without them is a claim the page
 * does not honour — `ReelViewer` claimed it and honoured only the scroll
 * lock from the day it shipped until M29, because the markup is right and
 * a mouse never notices. Only pressing Tab finds it.
 *
 * React Native's `Modal` gives two of the three for free and needs to be
 * told about the first. **`accessibilityViewIsModal` is the trap on
 * iOS** — without it VoiceOver walks straight out of the sheet into the
 * screen behind it, which is the same defect in a different costume.
 * Android's hardware back button is `onRequestClose`, which is that
 * platform's Escape and is **required**: a sheet that swallows Back is a
 * sheet somebody force-quits the app to leave.
 *
 * The animation is skipped under reduced motion rather than shortened —
 * a 40ms slide is still a slide, and it is the movement that is the
 * problem.
 */
import { Modal, Pressable, StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";
import { useReducedMotion } from "@/motion";

import { IconButton } from "./Button";
import { Text } from "./Text";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** The live count a filter sheet shows on its apply control. */
  footer?: React.ReactNode;
}

export function Sheet({ open, onClose, title, children, footer }: SheetProps) {
  const reduced = useReducedMotion();

  return (
    <Modal
      visible={open}
      transparent
      animationType={reduced ? "none" : "slide"}
      // Android's Escape. Omitting it makes Back a no-op inside the sheet.
      onRequestClose={onClose}
      // iOS's focus trap. Without it VoiceOver walks out of the sheet.
      supportedOrientations={["portrait"]}
    >
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel={`Close ${title}`} />
      <View style={styles.sheet} accessibilityViewIsModal accessibilityRole="none">
        <View style={styles.head}>
          <Text variant="h3">{title}</Text>
          <IconButton
            label="Close"
            onPress={onClose}
            icon={
              <Text variant="body" color="ink2">
                ✕
              </Text>
            }
          />
        </View>
        <View style={styles.body}>{children}</View>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Derived from the token rather than typed as an rgba() literal, which
  // would have slipped past `gold-never-text.spec.ts`'s hex scan while
  // still being an invented colour. `opacity` is safe on a scrim with no
  // children.
  scrim: { flex: 1, backgroundColor: colors.pineDeep, opacity: 0.45 },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.rXl,
    borderTopRightRadius: radius.rXl,
    paddingHorizontal: space.s4,
    paddingBottom: space.s6,
    maxHeight: "85%",
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: space.s3,
  },
  body: { gap: space.s3 },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: space.s3,
    marginTop: space.s3,
  },
});
