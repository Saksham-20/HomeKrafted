/**
 * The location ask — and the reason it can be closed three ways.
 *
 * Every one of these is a complete answer: share a fix, pick a sector, or
 * say not now. That is not politeness, it is the product rule — **the API
 * returns the whole catalogue when it is given no coordinates**, so a
 * visitor who declines is browsing a full shop rather than a filtered
 * one, and nothing on any screen is behind this. Most people decline a
 * location prompt; a marketplace that treats declining as a dead end has
 * turned its own front door into a permission dialog.
 *
 * **The picker sits under the GPS button, not behind a refusal.** The web
 * reaches it only after the browser prompt fails, which means somebody
 * who already knows they live in Sector 35 has to refuse a system dialog
 * to say so. Here both are on the sheet from the first render: on a phone
 * the OS prompt is heavier (it is a permission grant, not a one-off
 * question) and a list of twenty-one sectors is cheap.
 *
 * **The order of the areas is `areasByCity()`'s**, which groups
 * Chandigarh, Mohali and Panchkula and keeps the 21 curated coordinates
 * in their hand-checked order. They beat the pincode table by 1–5 km
 * inside the launch city, which is where almost every live kitchen is —
 * see `client/lib/geo.ts`, and note it must stay identical to
 * `server/src/common/geo.ts` or a buyer and a kitchen resolve to
 * different points.
 */
import { ScrollView, StyleSheet, View } from "react-native";

import { Button } from "@/components/Button";
import { Chip, ChipGroup } from "@/components/Chip";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { space } from "@/theme";

import { useLocation } from "./LocationContext";

export function LocationSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { area, areaGroups, dismiss, error, locating, requestDeviceLocation, setArea, source } =
    useLocation();

  return (
    <Sheet open={open} onClose={onClose} title="Where are we delivering?">
      <Text variant="body" color="muted" style={styles.lead}>
        {
          "We use it to show HomeKrafters that deliver to you and how far away they are. Skip it and you'll see everything."
        }
      </Text>

      {error ? (
        <Notice tone="info" style={styles.notice}>
          {error}
        </Notice>
      ) : null}

      <Button
        variant="primary"
        onPress={() => {
          void requestDeviceLocation().then((ok) => {
            // Only a fix closes the sheet. A refusal leaves it open on
            // the picker, which is the answer that still works — closing
            // here would end the conversation on the failure.
            if (ok) onClose();
          });
        }}
        busy={locating}
        style={styles.gps}
      >
        {locating ? "Finding you" : "Use my current location"}
      </Button>

      <ScrollView style={styles.list} contentContainerStyle={styles.listInner}>
        {areaGroups.map((group) => (
          <View key={group.city} style={styles.group}>
            <Eyebrow>{group.city}</Eyebrow>
            <ChipGroup label={`Areas in ${group.city}`}>
              {group.areas.map((option) => (
                <Chip
                  key={option.id}
                  selected={source === "area" && area?.id === option.id}
                  onPress={() => {
                    setArea(option.id);
                    onClose();
                  }}
                >
                  {option.label}
                </Chip>
              ))}
            </ChipGroup>
          </View>
        ))}
      </ScrollView>

      <Button
        variant="ghost"
        onPress={() => {
          // `dismiss()` keeps whatever is stored and only records that we
          // asked — closing this sheet must never cost somebody the area
          // they picked last week.
          dismiss();
          onClose();
        }}
      >
        Not now
      </Button>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { marginBottom: space.s3 },
  notice: { marginBottom: space.s3 },
  gps: { marginBottom: space.s4 },
  list: { maxHeight: 320 },
  listInner: { gap: space.s4, paddingBottom: space.s3 },
  group: { gap: space.s2 },
});
