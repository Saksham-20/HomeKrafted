/**
 * The delivery-day strip.
 *
 * The web's `SlotPicker` is a grid of radio-shaped buttons; here it is a
 * row of `Chip`s that **wraps**.
 *
 * It scrolled horizontally until it was measured: four rolling days at
 * "Mon 7 Sep" width come to about 410pt inside a card on a 393pt screen,
 * so the fourth chip rendered clipped mid-word against the card edge
 * with nothing to say it could be scrolled to. A hidden option is not a
 * choice. The list is a fixed four, so wrapping shows all of them at
 * every width and the discovery problem goes away rather than being
 * papered over with an edge fade.
 *
 * Two things it inherits and one it does not. It **inherits** the day
 * labels from `@shared/schedule` (people think "Tomorrow", then weekday —
 * "Thu 30 Jul" tells you nothing), and it inherits the rule that a day is
 * chosen, never assumed: the caller passes the selection and the first
 * option is what an unset one falls back to. It does **not** inherit the
 * struck-through closed days — those come from a kitchen's own
 * availability (`getScheduleDays`), and the marketplace checkout's list
 * is a plain rolling four days.
 */
import { StyleSheet, View } from "react-native";

import type { DeliveryDateOption } from "@shared/schedule";

import { Chip } from "@/components/Chip";
import { Text } from "@/components/Text";
import { space } from "@/theme";

export interface DatePickerProps {
  label: string;
  options: DeliveryDateOption[];
  value: string;
  onChange: (id: string) => void;
}

export function DatePicker({ label, options, value, onChange }: DatePickerProps) {
  return (
    <View style={styles.wrap}>
      <Text variant="small" color="ink2">
        {label}
      </Text>
      <View
        style={styles.row}
        // A row of chips is a group of choices, not a tablist — the web
        // kit's chip rows claimed `role="tablist"` and axe called it
        // critical, because a tablist may only contain tabs.
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {options.map((option) => (
          <Chip
            key={option.id}
            selected={option.id === value}
            onPress={() => onChange(option.id)}
          >
            {`${option.day} ${option.date}`}
          </Chip>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
});
