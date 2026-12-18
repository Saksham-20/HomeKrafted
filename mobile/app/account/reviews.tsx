/**
 * Your reviews — the ones written, and the orders still owed one.
 *
 * **Two reads, two states.** The web used `Promise.all`, so a failure in
 * either half threw the other away and the screen showed neither. These
 * are two queries: each has its own error and its own retry, and one
 * failing leaves the other rendered.
 *
 * **A review needs a delivered order** (M15). The pending list is the
 * server's answer to "what may this account review", so nothing here
 * offers a form for anything else — an open review endpoint on a platform
 * built on trusting a stranger's kitchen is a review-bombing surface.
 *
 * **A refusal is shown verbatim.** The server refuses on purpose, and its
 * sentence is the only thing saying what to do next.
 */
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";

import { apiErrorMessage } from "@shared/api/errors";
import { createReview, type PendingReview } from "@shared/api/reviews";
import { formatDate } from "@shared/format";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Field } from "@/components/Field";
import { ImageSlot } from "@/components/ImageSlot";
import { Notice } from "@/components/Notice";
import { Skeleton, SkeletonBlock } from "@/components/Skeleton";
import { StarRating } from "@/components/StarRating";
import { Text } from "@/components/Text";
import { PageHeader } from "@/components/PageHeader";
import { useMyReviews, usePendingReviews } from "@/query/profile";
import { colors, space } from "@/theme";
import { useDockPadding } from "@/components/dock";

/** The server refuses anything shorter, and saying so up front beats a 400. */
const MIN_BODY = 10;

export default function ReviewsScreen() {
  // Everything docked at the bottom of this screen — the tab bar where
  // there is one, and the cart bar while the basket holds something.
  const dockPad = useDockPadding();
  const { user } = useAuth();
  const signedIn = Boolean(user);
  const mine = useMyReviews(signedIn);
  const pending = usePendingReviews(signedIn);

  const [openTarget, setOpenTarget] = useState<string | null>(null);
  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [body, setBody] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Sign in to see your reviews"
          body="A review needs a delivered order behind it, so it lives with your account."
          action={{ label: "Sign in", onPress: () => router.push("/login") }}
        />
      </View>
    );
  }

  if (mine.isPending && pending.isPending) {
    return (
      <View style={styles.screen}>
        <Skeleton surface="reviews" own="your reviews">
          <SkeletonBlock height={110} />
          <SkeletonBlock height={110} style={styles.gap} />
        </Skeleton>
      </View>
    );
  }

  function closeForm() {
    setOpenTarget(null);
    setBody("");
    setRating(5);
    setShowErrors(false);
    setError(null);
  }

  async function submit(item: PendingReview) {
    // Guarded here, not only by `disabled` — the handler is reachable
    // from a submit and a disabled button is presentation.
    if (body.trim().length < MIN_BODY) {
      setShowErrors(true);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createReview({
        targetType: item.targetType,
        targetId: item.targetId,
        rating,
        body: body.trim(),
      });
      closeForm();
      // Both lists changed: one row leaves pending and joins mine.
      await Promise.all([mine.refetch(), pending.refetch()]);
    } catch (cause) {
      setError(apiErrorMessage(cause, "We couldn't post that review. Try again."));
    } finally {
      setSubmitting(false);
    }
  }

  const pendingRows = pending.data ?? [];
  const myRows = mine.data ?? [];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingBottom: dockPad }]}>
      <View style={styles.header}>
        <PageHeader
          eyebrow="Account"
          title="Your reviews"
          lead={"What you thought, and what a HomeKrafter is still waiting to hear."}
        />
      </View>

      <View style={styles.section}>
        <Eyebrow>Waiting on you</Eyebrow>
        {pending.isError ? (
          <Notice tone="danger" onRetry={() => void pending.refetch()}>
            {"We could not load what you can review. That is on us — your delivered orders are unchanged."}
          </Notice>
        ) : pendingRows.length === 0 ? (
          <Card style={styles.empty}>
            <Text variant="body" color="muted">
              {"Nothing waiting. A listing appears here once an order carrying it has been delivered."}
            </Text>
            {/*
              With both sections empty this screen had no control on it at
              all — a sweep found it and the wishlist as the app's only two
              dead ends. The sentence above already names what unlocks a
              review, so the door goes to the place that fact lives rather
              than to a browse page: an order has to be delivered first,
              and the orders screen carries its own way on from there.
            */}
            <Button variant="secondary" onPress={() => router.push("/(tabs)/orders")}>
              Your orders
            </Button>
          </Card>
        ) : (
          pendingRows.map((item) => {
            const key = `${item.targetType}:${item.targetId}`;
            const open = openTarget === key;
            return (
              <Card key={key} style={styles.pendingCard}>
                <View style={styles.pendingRow}>
                  <ImageSlot
                    src={item.imageSrc}
                    alt=""
                    label={item.imagePlaceholder}
                    width={56}
                    style={styles.thumb}
                  />
                  <View style={styles.pendingBody}>
                    <Text variant="cardTitle">{item.name}</Text>
                    <Text variant="small" color="muted">
                      {item.kind === "craft" ? "Gift · " : item.kind === "food" ? "Food · " : ""}
                      {item.vendorName}
                    </Text>
                  </View>
                  {!open ? (
                    <Button variant="secondary" onPress={() => setOpenTarget(key)}>
                      Review
                    </Button>
                  ) : null}
                </View>

                {open ? (
                  <View style={styles.form}>
                    <Text variant="small" color="ink2">
                      Your rating
                    </Text>
                    <StarRating value={rating} onChange={setRating} />
                    <Field
                      label={
                        item.kind === "food"
                          ? "How was it — taste, freshness, packing?"
                          : item.kind === "craft"
                            ? "How is it — finish, materials, packing?"
                            : "What was it like?"
                      }
                      value={body}
                      onChangeText={setBody}
                      multiline
                      numberOfLines={4}
                      maxLength={2000}
                      help="A sentence or two. This goes on the listing under your name."
                      error={
                        showErrors && body.trim().length < MIN_BODY
                          ? "A little more than that — at least a sentence."
                          : null
                      }
                    />
                    {error ? <Notice tone="danger">{error}</Notice> : null}
                    <View style={styles.formActions}>
                      <Button onPress={() => void submit(item)} disabled={submitting}>
                        {submitting ? "Posting…" : "Post review"}
                      </Button>
                      <Button variant="secondary" onPress={closeForm} disabled={submitting}>
                        Never mind
                      </Button>
                    </View>
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
      </View>

      <View style={styles.section}>
        <Eyebrow>Written</Eyebrow>
        {mine.isError ? (
          <Notice tone="danger" onRetry={() => void mine.refetch()}>
            {"We could not load the reviews you have written. That is on us — every one of them is still there."}
          </Notice>
        ) : myRows.length === 0 ? (
          <Card style={styles.empty}>
            <Text variant="body" color="muted">
              {"You haven't written one yet."}
            </Text>
          </Card>
        ) : (
          myRows.map((review) => (
            <Card key={review.id} style={styles.reviewCard}>
              <StarRating value={review.rating} caption={formatDate(review.createdAt)} />
              {review.title ? <Text variant="cardTitle">{review.title}</Text> : null}
              <Text variant="body">{review.body}</Text>
              {review.sellerReply ? (
                <View style={styles.reply}>
                  <Text variant="small" color="ink2">
                    Reply from the maker
                  </Text>
                  <Text variant="body">{review.sellerReply.body}</Text>
                </View>
              ) : null}
            </Card>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  centred: { flex: 1, backgroundColor: colors.bg, justifyContent: "center" },
  content: { padding: space.s4, gap: space.s5, paddingBottom: space.s8 },
  header: { gap: space.s1 },
  section: { gap: space.s2 },
  pendingCard: { gap: space.s3 },
  pendingRow: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  pendingBody: { flex: 1, gap: 2 },
  thumb: { width: 56, height: 56, borderRadius: 8 },
  form: { gap: space.s3 },
  formActions: { flexDirection: "row", gap: space.s2 },
  reviewCard: { gap: space.s2 },
  reply: {
    gap: 2,
    paddingTop: space.s2,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  empty: { gap: space.s3, alignItems: "flex-start" },
  gap: { marginTop: space.s3 },
});
