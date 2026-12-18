/**
 * HomeKrafter Customer Reviews & Chef Replies Screen.
 *
 * View diner feedback, verified ratings, and post personal chef replies.
 */
import { makerCopy } from "@shared/sell/kind-copy";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";

import { formatDate } from "@shared/format";

import { useAuth } from "@/auth/AuthContext";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Eyebrow } from "@/components/Eyebrow";
import { Notice } from "@/components/Notice";
import { PageHeader } from "@/components/PageHeader";
import { SkeletonBlock } from "@/components/Skeleton";
import { StarRating } from "@/components/StarRating";
import { Text } from "@/components/Text";
import { MessageSquare, ShieldCheck, Star } from "@/components/icons";
import { useMySeller, useReplySellerReview, useSellerReviews } from "@/query/seller";
import { colors, radius, space } from "@/theme";

export default function SellerReviewsScreen() {
  const { user } = useAuth();
  const sellerQuery = useMySeller(Boolean(user));
  const seller = sellerQuery.data;

  const reviewsQuery = useSellerReviews(seller?.vendorId);
  const replyMutation = useReplySellerReview();

  const reviews = reviewsQuery.data ?? [];

  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSendReply = async (reviewId: string) => {
    if (!replyText.trim()) return;
    setErrorMessage(null);
    try {
      await replyMutation.mutateAsync({ reviewId, reply: replyText.trim() });
      setReplyingId(null);
      setReplyText("");
      void reviewsQuery.refetch();
    } catch {
      setErrorMessage("Could not post your reply. Please try again.");
    }
  };

  const onRefresh = () => {
    void reviewsQuery.refetch();
  };

  if (sellerQuery.isPending || reviewsQuery.isPending) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <PageHeader eyebrow="Feedback" title="Customer Reviews" lead="Loading customer reviews..." />
        <SkeletonBlock height={80} />
        <SkeletonBlock height={140} />
      </ScrollView>
    );
  }

  if (sellerQuery.isError || reviewsQuery.isError || !seller) {
    return (
      <View style={styles.centred}>
        <EmptyState
          title="Reviews unavailable"
          body="There was an error loading buyer reviews for your shop."
          action={{ label: "Retry", onPress: onRefresh }}
        />
      </View>
    );
  }

  const averageRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : "5.0";

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={reviewsQuery.isRefetching} onRefresh={onRefresh} tintColor={colors.pine} />}
    >
      <PageHeader
        eyebrow="HomeKrafter Community"
        title="Customer Reviews"
        lead={`Feedback from buyers about your ${makerCopy(seller?.specialties).products}.`}
      />

      {errorMessage ? <Notice tone="danger">{errorMessage}</Notice> : null}

      {/* Rating Overview Card */}
      <Card style={styles.ratingCard}>
        <View style={styles.ratingLeft}>
          <Text variant="h1" color="pine">{`★ ${averageRating}`}</Text>
          <Text variant="small" color="muted">
            {`${reviews.length} verified customer ${reviews.length === 1 ? "review" : "reviews"}`}
          </Text>
        </View>
        <Text variant="small" color="muted">
          Buyers appreciate personal touches and maker replies to their reviews!
        </Text>
      </Card>

      {/* Reviews List */}
      <View style={styles.reviewsList}>
        <Eyebrow>Customer Feedback</Eyebrow>

        {reviews.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Star size={32} color={colors.muted} strokeWidth={1.5} />
            <Text variant="cardTitle">No reviews yet</Text>
            <Text variant="small" color="muted">
              Customer reviews and ratings will appear here as orders are fulfilled.
            </Text>
          </Card>
        ) : (
          reviews.map((review) => {
            const isReplying = replyingId === review.id;

            return (
              <Card key={review.id} style={styles.reviewCard}>
                {/* Header: User name, Rating, Date */}
                <View style={styles.reviewHeader}>
                  <View style={styles.reviewerInfo}>
                    <Text variant="cardTitle">{review.userName || "Verified Buyer"}</Text>
                    <View style={styles.verifiedRow}>
                      <ShieldCheck size={12} color={colors.pine} strokeWidth={2} />
                      <Text variant="small" color="pine">Verified Purchase</Text>
                    </View>
                  </View>
                  <Text variant="small" color="muted">{formatDate(review.createdAt)}</Text>
                </View>

                <StarRating value={review.rating} size={14} />

                {review.title ? (
                  <Text variant="body">{review.title}</Text>
                ) : null}

                <Text variant="body" color="ink">{review.body}</Text>

                {/* Existing Seller Reply */}
                {review.sellerReply ? (
                  <View style={styles.replyBox}>
                    <View style={styles.replyBadge}>
                      <MessageSquare size={12} color={colors.pine} strokeWidth={2} />
                      <Text variant="small" color="pine">Your reply</Text>
                      <Text variant="small" color="muted">{`· ${formatDate(review.sellerReply.createdAt)}`}</Text>
                    </View>
                    <Text variant="small" color="ink2">{review.sellerReply.body}</Text>
                  </View>
                ) : isReplying ? (
                  /* Inline Reply Form */
                  <View style={styles.replyForm}>
                    <TextInput
                      style={styles.replyInput}
                      placeholder="Write a personal thank you or reply..."
                      placeholderTextColor={colors.muted}
                      value={replyText}
                      onChangeText={setReplyText}
                      multiline
                      numberOfLines={3}
                    />
                    <View style={styles.replyActions}>
                      <Button
                        variant="secondary"
                        onPress={() => {
                          setReplyingId(null);
                          setReplyText("");
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="primary"
                        onPress={() => void handleSendReply(review.id)}
                        disabled={replyMutation.isPending || !replyText.trim()}
                      >
                        {replyMutation.isPending ? "Sending..." : "Post Reply"}
                      </Button>
                    </View>
                  </View>
                ) : (
                  /* Action to Open Reply */
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Reply to review by ${review.userName}`}
                    onPress={() => {
                      setReplyingId(review.id);
                      setReplyText("");
                    }}
                    style={styles.replyBtn}
                  >
                    <MessageSquare size={14} color={colors.pine} strokeWidth={2} />
                    <Text variant="small" color="pine">Reply as Maker</Text>
                  </Pressable>
                )}
              </Card>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.s4, gap: space.s4, paddingBottom: space.s8 },
  centred: { flex: 1, justifyContent: "center", padding: space.s4, backgroundColor: colors.bg },
  ratingCard: {
    padding: space.s4,
    gap: space.s2,
    backgroundColor: colors.surface2,
    borderColor: colors.border,
  },
  ratingLeft: { gap: 2 },
  reviewsList: { gap: space.s3 },
  emptyCard: {
    padding: space.s6,
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
  },
  reviewCard: {
    gap: space.s2,
    padding: space.s4,
  },
  reviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  reviewerInfo: { gap: 2 },
  verifiedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  replyBox: {
    backgroundColor: colors.surface2,
    padding: space.s3,
    borderRadius: radius.rSm,
    borderLeftWidth: 3,
    borderLeftColor: colors.pine,
    gap: space.s1,
    marginTop: space.s1,
  },
  replyBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s1,
  },
  replyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s1,
    paddingTop: space.s2,
    minHeight: 44,
  },
  replyForm: {
    gap: space.s2,
    marginTop: space.s2,
  },
  replyInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.rSm,
    padding: space.s3,
    backgroundColor: colors.surface,
    minHeight: 80,
    textAlignVertical: "top",
  },
  replyActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space.s2,
  },
});
