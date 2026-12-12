/**
 * The occasions hub.
 *
 * **`lib/occasions.ts` never reads the clock** — every function takes
 * `now`. On the web that exists so a Server Component can compute a
 * countdown once and ship it as text, because deriving "today" again
 * during hydration is React #418. There is no server render here, and
 * the rule is kept anyway: `now` is read once per render at the top and
 * threaded down, so two components on this screen cannot disagree about
 * what day it is mid-render.
 *
 * **`celebratedOn` is an absolute date, never a recurrence rule.**
 * Diwali, Raksha Bandhan and Karwa Chauth are lunisolar and land on a
 * different Gregorian date every year, so there is no "repeats yearly"
 * flag and no `MM-DD` column — either would be wrong for exactly the
 * occasions this hub exists for. An admin rolls them forward. `null` (or,
 * over the wire, `undefined`) is **evergreen**, not missing: a birthday
 * has no season, and giving it a countdown would invent an urgency it
 * does not have.
 *
 * **A row shows what is on the shelf.** Nine identical white cards each
 * holding one word is a settings menu, on a page whose own subtitle
 * promises "something to give" and then shows nothing to give. The
 * thumbnails are the **listings actually tagged with that occasion**,
 * taken from the catalogue this screen has already fetched — never a
 * stock photograph and never a coloured emoji disc, which is the generic
 * delivery-app tile row `DESIGN.md` exists to avoid. They are purely
 * additive: an occasion nothing is filed under, or a catalogue read that
 * failed, renders the row exactly as before rather than a gap.
 *
 * **The three sections are disjoint here and are not on the web.** The
 * "Gift guides" list renders every `Collection`, including ones already
 * attached to an occasion shown under "Coming up" — so a Diwali guide
 * appears twice on one screen, and the second appearance is also where
 * the home page's seasonal band already sends people. A guide whose
 * occasion is on this screen is reached through that occasion.
 */
import { useMemo } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { countdownLabel, groupOccasions } from "@shared/occasions";
import type { Product } from "@shared/types";

import { Card } from "@/components/Card";
import { ChevronRight } from "@/components/icons";
import { ImageSlot } from "@/components/ImageSlot";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { Text } from "@/components/Text";
import { useAllProducts, useCollections, useOccasions } from "@/query/catalogue";
import { useLocation } from "@/location/LocationContext";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

/** How many thumbnails a row shows before it stops being a preview. */
const PREVIEW = 4;
const THUMB = 56;

export default function CollectionsScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const occasions = useOccasions();
  const collections = useCollections();
  const { coords } = useLocation();
  /*
    The same catalogue read the browse tabs use, so this costs one cached
    query rather than a request per occasion. Location-aware for the same
    reason browse is: a shelf previewing something nobody near you makes
    is a shelf that disappoints on the next tap.
  */
  const products = useAllProducts(coords);

  // Read once, threaded down. Two components deriving "today"
  // independently is how a countdown and its own heading disagree.
  const now = useMemo(() => new Date(), []);
  const seasons = useMemo(
    () => groupOccasions(occasions.data ?? [], now),
    [occasions.data, now],
  );

  // A guide attached to an occasion that is on this screen is reached
  // through that occasion. Listing it again under "Gift guides" is the
  // same destination twice, worded differently.
  const shownOccasionIds = useMemo(
    () =>
      new Set([
        ...seasons.upcoming.map((entry) => entry.occasion.id),
        ...seasons.evergreen.map((occasion) => occasion.id),
      ]),
    [seasons],
  );
  const guides = (collections.data ?? []).filter(
    (collection) => !collection.occasionId || !shownOccasionIds.has(collection.occasionId),
  );

  /*
    Grouped once, not filtered per row: nine occasions over a hundred
    listings is nine hundred predicate calls on every render otherwise.
  */
  const byOccasion = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const product of products.data ?? []) {
      for (const occasionId of product.occasionIds ?? []) {
        const list = map.get(occasionId);
        if (list) list.push(product);
        else map.set(occasionId, [product]);
      }
    }
    return map;
  }, [products.data]);

  if (occasions.error) {
    return (
      <View style={styles.screen}>
        <Notice tone="danger" onRetry={() => void occasions.refetch()}>
          {"We could not load the occasions. That is on us."}
        </Notice>
      </View>
    );
  }

  if (occasions.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="collections">
          <SkeletonBlock height={72} />
          <SkeletonBlock height={72} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  const nothing =
    seasons.upcoming.length === 0 && seasons.evergreen.length === 0 && guides.length === 0;

  return (
    <ScrollView contentContainerStyle={[styles.screen, { paddingBottom: dockPad }]}>
      <Text variant="h1">Occasions</Text>
      <Text variant="body" color="muted">
        {"Something to give, for the day it is for."}
      </Text>

      {nothing ? (
        <EmptyState
          title="Nothing is coming up"
          body="Occasions are set by hand, and none are on the calendar right now. The catalogue is still here."
          action={{ label: "Browse gifts", onPress: () => router.push("/(tabs)/gifts") }}
        />
      ) : null}

      {seasons.upcoming.length > 0 ? (
        <View style={styles.group}>
          <Eyebrow>Coming up</Eyebrow>
          {seasons.upcoming.map(({ occasion, days }) => (
            <OccasionRow
              key={occasion.id}
              name={occasion.name}
              meta={countdownLabel(days)}
              preview={byOccasion.get(occasion.id) ?? []}
              onPress={() => router.push(`/collections/${occasion.slug}`)}
            />
          ))}
        </View>
      ) : null}

      {seasons.evergreen.length > 0 ? (
        <View style={styles.group}>
          {/* Listed apart, with no countdown. A birthday has no season. */}
          <Eyebrow>Any time</Eyebrow>
          {seasons.evergreen.map((occasion) => (
            <OccasionRow
              key={occasion.id}
              name={occasion.name}
              meta={occasion.tagline}
              preview={byOccasion.get(occasion.id) ?? []}
              onPress={() => router.push(`/collections/${occasion.slug}`)}
            />
          ))}
        </View>
      ) : null}

      {guides.length > 0 ? (
        <View style={styles.group}>
          <Eyebrow>Gift guides</Eyebrow>
          {guides.map((collection) => (
            <Card
              key={collection.id}
              style={styles.row}
              onPress={() => router.push(`/guides/${collection.slug}`)}
            >
              <Text variant="cardTitle">{collection.title}</Text>
              {collection.description ? (
                <Text variant="small" color="muted">
                  {collection.description}
                </Text>
              ) : null}
            </Card>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

/**
 * One occasion, with a look at what is filed under it.
 *
 * The count is the honest half of the preview: four thumbnails over
 * forty listings and over four look identical, and "12 gifts" is what
 * tells them apart. An occasion with nothing filed under it says so
 * plainly rather than rendering an empty strip — a shelf that is bare
 * today is a fact, not a rendering fault.
 */
function OccasionRow({
  name,
  meta,
  preview,
  onPress,
}: {
  name: string;
  meta?: string;
  preview: Product[];
  onPress: () => void;
}) {
  const shown = preview.slice(0, PREVIEW);
  return (
    <Card
      style={styles.row}
      label={`${name}${preview.length ? `, ${preview.length} gifts` : ""}`}
      onPress={onPress}
    >
      <View style={styles.rowHead}>
        <View style={styles.rowWho}>
          <Text variant="cardTitle">{name}</Text>
          {meta ? (
            <Text variant="small" color="muted">
              {meta}
            </Text>
          ) : null}
        </View>
        <ChevronRight size={20} color={colors.muted} strokeWidth={1.75} />
      </View>
      {shown.length > 0 ? (
        <View style={styles.thumbs}>
          {shown.map((product) => (
            <ImageSlot
              key={product.id}
              src={product.images[0]?.src}
              /* The occasion's own name is the next thing on screen and
                 the strip is decoration for it — announcing four product
                 names here would read the shelf out twice. */
              alt=""
              label={product.images[0]?.placeholder ?? product.name}
              width={THUMB}
              ratio={1}
            />
          ))}
          <Text variant="small" color="muted" style={styles.count}>
            {preview.length === 1 ? "1 gift" : `${preview.length} gifts`}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { padding: space.s4, gap: space.s4, backgroundColor: colors.bg, flexGrow: 1 },
  group: { gap: space.s2 },
  row: { gap: space.s3 },
  rowHead: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  rowWho: { flexShrink: 1, flexGrow: 1, gap: 2 },
  thumbs: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  count: { flexShrink: 1 },
  gap: { marginTop: space.s3 },
});
