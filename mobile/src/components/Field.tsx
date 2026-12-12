/**
 * A labelled input, and the reason it is a component.
 *
 * Thirteen screens on the web each carried a private input recipe — 11px
 * mono uppercase labels among them, which is receipt type used as a form
 * label — before `components/portal/` existed. The rule that came out of
 * it holds here: **a screen composes this; it does not write a
 * `TextInput`.** A bare styled input in a feature file is the drift
 * starting again.
 *
 * Three things it wires that are easy to leave out:
 *
 * * **The label is always present and is never the placeholder.** A
 *   placeholder disappears the moment somebody types, so a form that
 *   labels its fields that way is unlabelled for everyone re-reading what
 *   they entered — and unlabelled outright for a screen reader.
 * * **An error is announced, not only coloured.** It carries
 *   `accessibilityLiveRegion` and rides on the input's
 *   `accessibilityHint`, because a red border says nothing to anybody not
 *   looking at it.
 * * **`aria-describedby` has no React Native analogue**, so the help text
 *   and the error are folded into the hint instead. That is the honest
 *   translation: the association is what mattered, not the attribute.
 *
 * The web's 16px minimum does **not** transfer, and it is worth saying
 * why: it exists because iOS Safari zooms the page when a focused control
 * is smaller than that and does not zoom back out. React Native does not
 * zoom, so the type scale's own 15px body size is correct here. Don't
 * "fix" this to 16 by analogy.
 */
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { colors, radius, space, textColors, useTypeScale } from "@/theme";
import { MIN_TAP } from "./Button";

import { Text } from "./Text";

export interface FieldProps extends Omit<TextInputProps, "style" | "placeholder"> {
  label: string;
  /** Steady guidance. Shown under the field and folded into the hint. */
  help?: string;
  /** The server's refusal, or a validation failure. Announced. */
  error?: string | null;
  /** A short example, never a substitute for the label. */
  example?: string;
}

export function Field({ label, help, error, example, ...input }: FieldProps) {
  const scale = useTypeScale();
  const hint = [help, error].filter(Boolean).join(". ") || undefined;

  return (
    <View style={styles.wrap}>
      <Text variant="small" color="ink2">
        {label}
      </Text>
      <TextInput
        {...input}
        placeholder={example}
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        accessibilityHint={hint}
        style={[
          styles.input,
          { fontFamily: scale.body.fontFamily, fontSize: scale.body.fontSize },
          error ? styles.inputError : null,
        ]}
      />
      {help && !error ? (
        <Text variant="small" color="muted">
          {help}
        </Text>
      ) : null}
      {error ? (
        <Text
          variant="small"
          color="terracotta"
          accessibilityLiveRegion="assertive"
          accessibilityRole="alert"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s1 },
  input: {
    minHeight: MIN_TAP,
    paddingHorizontal: space.s3,
    borderWidth: 1,
    borderColor: colors.border2,
    borderRadius: radius.rMd,
    backgroundColor: colors.surface,
    color: textColors.ink,
  },
  inputError: { borderColor: colors.terracotta },
});
