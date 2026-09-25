/**
 * A labelled input. Copied and adapted from `mobile/src/components/Field.tsx`
 * — same rule: **a screen composes this; it does not write a `TextInput`.**
 *
 * * **The label is always present and is never the placeholder.**
 * * **An error is announced, not only coloured** — `accessibilityLiveRegion`
 *   plus the input's `accessibilityHint`.
 * * **`aria-describedby` has no React Native analogue**, so help text and
 *   the error fold into the hint instead.
 *
 * The input's own text sits on the app-wide 18px body size (`theme/index.ts`'s
 * documented override) rather than the brand token's 15px — same "gloves
 * and sunlight" reasoning as `Button`'s 56pt `MIN_TAP`, and it means the
 * web's 16px-Safari-zoom floor is moot twice over here.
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
          input.multiline ? styles.inputMultiline : null,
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
    paddingHorizontal: space.s4,
    borderWidth: 1,
    borderColor: colors.border2,
    borderRadius: radius.rMd,
    backgroundColor: colors.surface,
    color: textColors.ink,
  },
  // A multi-line box (a support message, a deletion reason) starts at the
  // top and is tall enough to see what is being written; a single-line
  // field keeps the 56pt tap height.
  inputMultiline: { minHeight: 132, paddingTop: space.s3, paddingBottom: space.s3, textAlignVertical: "top" },
  inputError: { borderColor: colors.terracotta },
});
