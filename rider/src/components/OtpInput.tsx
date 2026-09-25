/**
 * The 4-box delivery-code entry (docs/RIDER-APP.md §2.3/R5b — "enter 4-digit
 * delivery OTP"). The rider is never sent this code by the app (see the
 * block comment in `src/api/types.ts`); it's what the buyer reads out or
 * shows on their own order page, typed back here and compared server-side
 * (`server/src/rider/otp-lock.ts#otpMatches`). Sanitising and paste-splitting
 * are pure in `src/jobs/otp.ts`; this component is the four `TextInput`s
 * and the auto-advance/backspace wiring around them.
 */
import { useRef } from "react";
import { StyleSheet, TextInput, View } from "react-native";

import { colors, radius, space, textColors, useTypeScale } from "@/theme";
import { distributeOtpPaste, sanitizeOtpChar } from "@/jobs/otp";
import { Text } from "./Text";

export interface OtpInputProps {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  error?: string | null;
  disabled?: boolean;
}

export function OtpInput({ label, value, onChange, error, disabled = false }: OtpInputProps) {
  const scale = useTypeScale();
  const refs = useRef<(TextInput | null)[]>([null, null, null, null]);

  function setDigit(index: number, raw: string) {
    if (raw.length > 1) {
      // A paste or an autofill suggestion landed the whole code in one box.
      onChange(distributeOtpPaste(value, index, raw));
      refs.current[3]?.focus();
      return;
    }
    const digit = sanitizeOtpChar(raw);
    const next = [...value];
    next[index] = digit;
    onChange(next);
    if (digit && index < 3) refs.current[index + 1]?.focus();
  }

  function onKeyPress(index: number, key: string) {
    if (key === "Backspace" && !value[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  }

  return (
    <View style={styles.wrap}>
      <Text variant="small" color="ink2">
        {label}
      </Text>
      <View style={styles.row}>
        {[0, 1, 2, 3].map((index) => (
          <TextInput
            key={index}
            ref={(el) => {
              refs.current[index] = el;
            }}
            value={value[index] ?? ""}
            onChangeText={(text) => setDigit(index, text)}
            onKeyPress={({ nativeEvent }) => onKeyPress(index, nativeEvent.key)}
            keyboardType="number-pad"
            maxLength={index === 0 ? 4 : 1} // box 0 also accepts a full paste/autofill
            editable={!disabled}
            accessibilityLabel={`${label}, digit ${index + 1} of 4`}
            style={[
              styles.box,
              { fontFamily: scale.h2.fontFamily, fontSize: 28, color: textColors.ink },
              error ? styles.boxError : null,
            ]}
          />
        ))}
      </View>
      {error ? (
        <Text variant="small" color="terracotta" accessibilityLiveRegion="assertive" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const BOX_SIZE = 64;

const styles = StyleSheet.create({
  wrap: { gap: space.s2 },
  row: { flexDirection: "row", gap: space.s3 },
  box: {
    width: BOX_SIZE,
    height: BOX_SIZE,
    borderWidth: 1.5,
    borderColor: colors.border2,
    borderRadius: radius.rMd,
    backgroundColor: colors.surface,
    textAlign: "center",
  },
  boxError: { borderColor: colors.terracotta },
});
