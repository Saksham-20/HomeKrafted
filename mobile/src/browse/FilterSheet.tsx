/**
 * The full facet set, in a bottom sheet.
 *
 * The web has two renderings of these controls — dropdown popovers for
 * the two or three most-used facets, and `MobileFilterSheet` for
 * everything — fed from **one** set of option arrays so they cannot
 * drift. A phone has one width, so it gets the sheet and nothing else,
 * and the arrays are built here once.
 *
 * Rules carried over, each of which is a decision rather than a style:
 *
 * * **A zero-count row is dimmed and disabled, never hidden**, and the
 *   dead rows are partitioned *after* the usable ones. Hiding them makes
 *   the list length change under the reader's thumb every time they tick
 *   something; leaving them interleaved makes the list mostly dead ends.
 * * **A count is every shelf a listing sits on**, primary and M58 extras
 *   (`browse-facets.ts#productShelves`). Counting the primary alone put a
 *   populated shelf behind a disabled "0".
 * * **An M58 parent is a heading, not a checkbox.** Nothing files
 *   directly under one, so as a row it is permanently zero-count — which
 *   is precisely the dimmed-and-disabled treatment above, applied to the
 *   one row that is a category *group*. `splitCategorySections` is what
 *   tells them apart.
 * * **Occasions is the one group that starts closed**, and it opens
 *   itself when the screen was deep-linked with occasions selected.
 *   Otherwise every link from an occasion hub lands on a sheet whose
 *   matching filter is folded away.
 * * **Veg and non-veg lead the dietary list** (`DIETARY_OPTIONS`), because
 *   on an Indian food marketplace that is the filter people reach for
 *   first and the rest are refinements.
 *
 * **The closed sheet is unmounted, and that is the port of a subtle web
 * rule.** `MobileFilterSheet` keeps its children mounted behind
 * `visibility: hidden` + `aria-hidden`; the `visibility` half is what
 * takes them out of the tab order, and `aria-hidden` alone over focusable
 * elements is itself a violation. React Native's `Modal` has no
 * equivalent of either, so the honest port is not rendering them —
 * `<Sheet>` mounts on `open` and unmounts on close, which is why this
 * component holds no state that must survive a close.
 *
 * **Price is bands, not a slider.** The web drags a two-handle range; RN
 * has no built-in slider and `@react-native-community/slider` is a native
 * module — a dev-client rebuild for a control that is awkward under a
 * thumb anyway. Bands are what Swiggy and Zomato ship, and they write the
 * same `[min, max]` the codec already carries, so a deep-linked
 * `?minPrice=&maxPrice=` still round-trips and a share back out is still
 * a web-compatible URL.
 */
import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import {
  DIETARY_LABELS,
  DIETARY_OPTIONS,
  SHIPPING_LABELS,
} from "@shared/browse-facets";
import { SHIPPING_SCOPE_VALUES } from "@shared/browse-params";
import { splitCategorySections } from "@shared/category-sections";
import { formatCurrency } from "@shared/format";
import type { Category, DietaryTag, Occasion } from "@shared/types";

import { Button } from "@/components/Button";
import { Chip, ChipGroup } from "@/components/Chip";
import { Eyebrow } from "@/components/Eyebrow";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { space } from "@/theme";

import { priceBandsFor, type PriceBand } from "./price-bands";
import type { useBrowseFilters } from "./useBrowseFilters";

type Browse = ReturnType<typeof useBrowseFilters>;

export interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  browse: Browse;
  categories: Category[];
  occasions: Occasion[];
}

interface Row {
  key: string;
  label: string;
  count: number;
  selected: boolean;
  onToggle: () => void;
}

/** Usable rows first, dead ones after — never hidden, never interleaved. */
function partition(rows: Row[]): Row[] {
  return [...rows.filter((r) => r.count > 0 || r.selected), ...rows.filter((r) => r.count === 0 && !r.selected)];
}

function OptionRows({ rows }: { rows: Row[] }) {
  return (
    <ChipGroup label="Filter options">
      {partition(rows).map((row) => (
        <Chip
          key={row.key}
          selected={row.selected}
          // A zero-count row is disabled, not absent: the list keeps its
          // shape as filters change, and the reader can see the shelf
          // exists and is empty under what they have already ticked.
          disabled={row.count === 0 && !row.selected}
          onPress={row.onToggle}
        >
          {`${row.label} ${row.count}`}
        </Chip>
      ))}
    </ChipGroup>
  );
}

function Group({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View style={styles.group}>
      <Button variant="ghost" onPress={() => setOpen((v) => !v)} hint={open ? "Collapse" : "Expand"}>
        {`${title} ${open ? "−" : "+"}`}
      </Button>
      {open ? children : null}
    </View>
  );
}

export function FilterSheet({
  open,
  onClose,
  browse,
  categories,
  occasions,
}: FilterSheetProps) {
  const split = useMemo(() => splitCategorySections(categories), [categories]);
  const bands = useMemo<PriceBand[]>(() => priceBandsFor(browse.priceBounds), [browse.priceBounds]);

  const categoryRow = (category: Category): Row => ({
    key: category.id,
    label: category.name,
    count: browse.counts.category.get(category.id) ?? 0,
    selected: browse.selectedCategories.has(category.id),
    onToggle: () => browse.toggleCategory(category.id),
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filters"
      footer={
        <View style={styles.footer}>
          <Button variant="ghost" onPress={browse.clearFilters}>
            Clear all
          </Button>
          <Button variant="primary" onPress={onClose}>
            {/* Live, because the whole point of a sheet over a grid you
                cannot see is knowing what you are about to get. */}
            {`Show ${browse.filtered.length} ${browse.filtered.length === 1 ? "result" : "results"}`}
          </Button>
        </View>
      }
    >
      <ScrollView contentContainerStyle={styles.body}>
        <Group title="Category">
          <OptionRows rows={split.flat.map(categoryRow)} />
          {split.sections.map((section) => (
            <View key={section.parent.id} style={styles.section}>
              {/* The parent is a heading. Nothing files directly under
                  one, so as a checkbox it would be a permanent zero. */}
              <Eyebrow>{section.parent.name}</Eyebrow>
              <OptionRows rows={section.children.map(categoryRow)} />
            </View>
          ))}
        </Group>

        {/*
          Read off the hook rather than passed in beside it. Told twice,
          the sheet can offer a facet the grid ignores — which is the
          shape `/gifts` ships today: `?diet=` decoded, held and
          re-serialised while the predicate hard-codes an empty set.
        */}
        {browse.ownsDietary ? (
          <Group title="Dietary">
            <OptionRows
              rows={DIETARY_OPTIONS.map((tag: DietaryTag) => ({
                key: tag,
                label: DIETARY_LABELS[tag],
                count: browse.counts.dietary.get(tag) ?? 0,
                selected: browse.selectedDietary.has(tag),
                onToggle: () => browse.toggleDietary(tag),
              }))}
            />
          </Group>
        ) : null}

        <Group title="Delivery">
          <OptionRows
            rows={SHIPPING_SCOPE_VALUES.map((scope) => ({
              key: scope,
              label: SHIPPING_LABELS[scope],
              count: browse.counts.shipping.get(scope) ?? 0,
              selected: browse.selectedShipping.has(scope),
              onToggle: () => browse.toggleShipping(scope),
            }))}
          />
        </Group>

        <Group
          title="Occasion"
          // The one group that starts closed — and it opens itself when
          // the screen arrived from an occasion hub, or the matching
          // filter is folded away on exactly the journey that set it.
          defaultOpen={browse.selectedOccasions.size > 0}
        >
          <OptionRows
            rows={occasions.map((occasion) => ({
              key: occasion.id,
              label: occasion.name,
              count: browse.counts.occasion.get(occasion.id) ?? 0,
              selected: browse.selectedOccasions.has(occasion.id),
              onToggle: () => browse.toggleOccasion(occasion.id),
            }))}
          />
        </Group>

        {bands.length > 0 ? (
          <Group title="Price">
            <ChipGroup label="Price range">
              {bands.map((band) => {
                const selected =
                  browse.priceRange !== null &&
                  browse.priceRange[0] === band.min &&
                  browse.priceRange[1] === band.max;
                return (
                  <Chip
                    key={band.key}
                    selected={selected}
                    onPress={() => browse.setPrice(selected ? null : [band.min, band.max])}
                  >
                    {band.label}
                  </Chip>
                );
              })}
            </ChipGroup>
          </Group>
        ) : null}

        <Group title="Offers">
          <ChipGroup label="Offers">
            <Chip
              selected={browse.saleOnly}
              disabled={browse.counts.sale === 0 && !browse.saleOnly}
              onPress={() => browse.setSaleOnly(!browse.saleOnly)}
            >
              {`On sale ${browse.counts.sale}`}
            </Chip>
          </ChipGroup>
        </Group>

        {browse.priceBounds ? (
          <Text variant="small" color="muted">
            {`Prices from ${formatCurrency(browse.priceBounds[0])} to ${formatCurrency(browse.priceBounds[1])}`}
          </Text>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.s5, paddingBottom: space.s4 },
  group: { gap: space.s3 },
  section: { gap: space.s2, marginTop: space.s3 },
  footer: { flexDirection: "row", gap: space.s3, alignItems: "center" },
});
