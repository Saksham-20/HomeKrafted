/**
 * The Cash tab's balance-vs-limit bar. The clamp is
 * `src/cash/ledger.ts#cashBarPercent`, pure and unit-tested; this only
 * draws. Turns terracotta once blocked — the same colour the codBlocked
 * banner uses, so the bar and the banner read as one fact, not two.
 */
import { StyleSheet, View } from "react-native";

import { colors, radius } from "@/theme";
import { cashBarPercent } from "@/cash/ledger";

export interface BalanceBarProps {
  balance: number;
  limit: number;
  blocked: boolean;
}

export function BalanceBar({ balance, limit, blocked }: BalanceBarProps) {
  const percent = cashBarPercent(balance, limit);
  return (
    <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.fill, { width: `${percent}%` }, blocked ? styles.fillBlocked : null]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 10, borderRadius: radius.rPill, backgroundColor: colors.border, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.pine, borderRadius: radius.rPill },
  fillBlocked: { backgroundColor: colors.terracotta },
});
