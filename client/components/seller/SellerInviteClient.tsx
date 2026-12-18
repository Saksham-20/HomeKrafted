"use client";

import { useAuth } from "@/lib/auth/AuthContext";
import { makerCopy } from "@/lib/sell/kind-copy";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { SellerPageHeader } from "./SellerPageHeader";
import { apiErrorMessage, getSellerInvites, type SellerInvites } from "@/lib/api";
import { formatDate } from "@/lib/format";
import styles from "./SellerInviteClient.module.css";

/**
 * "Bring a maker" (2026-12-13). No cash: when a maker who joined through
 * this link has five products on sale, both shops get a week featured;
 * three such makers earn the "Community maker" badge.
 */
export function SellerInviteClient() {
  const [data, setData] = useState<SellerInvites | null>(null);
  const { seller } = useAuth();
  const copyForMaker = makerCopy(seller?.specialties);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let ignore = false;
    getSellerInvites()
      .then((next) => !ignore && setData(next))
      .catch((err: unknown) => !ignore && setError(apiErrorMessage(err, "We couldn’t load your invite link.")));
    return () => {
      ignore = true;
    };
  }, [reload]);

  const message = data
    ? `I sell ${copyForMaker.label ? copyForMaker.products : "what I make"} on Homekrafted. You should too! Apply with my link and once your shop has ${data.liveListingsForReward} listings on sale, we both get featured for a week: ${data.link}`
    : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <SellerPageHeader
        title="Invite a maker"
        subtitle="Know someone who makes lovely things at home? Bring them to Homekrafted and you both get seen."
      />

      {error ? (
        <Notice
          tone="danger"
          actions={
            <Button size="sm" variant="secondary" onClick={() => { setError(null); setReload((n) => n + 1); }}>
              Try again
            </Button>
          }
        >
          {error}
        </Notice>
      ) : !data ? (
        <LoadingRows rows={3} />
      ) : (
        <>
          <Card padding="md" className={styles.card}>
            <h2 className={styles.title}>Your link</h2>
            <p className={styles.link}>{data.link}</p>
            <div className={styles.actions}>
              <Button
                variant="whatsapp"
                onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener")}
              >
                Share on WhatsApp
              </Button>
              <Button variant="secondary" onClick={copy}>
                {copied ? "Copied" : "Copy message"}
              </Button>
            </div>
          </Card>

          <Card padding="md" className={styles.card}>
            <h2 className={styles.title}>How it works</h2>
            <ol className={styles.steps}>
              <li>Your friend applies with your link, and we approve their shop.</li>
              <li>
                When their shop has {data.liveListingsForReward} products on sale, <strong>you both</strong> get your best
                product featured on Homekrafted for {data.rewardDays} days.
              </li>
              <li>
                Bring {data.communityMakerAt} makers who open their shops and your shop page shows a{" "}
                <strong>Community maker</strong> badge. Community makers are first in line for Maker of the week, on
                our home page and social media.
              </li>
            </ol>
            {data.communityMaker ? (
              <Notice tone="success">You’re a Community maker. Thank you for bringing makers to Homekrafted.</Notice>
            ) : null}
          </Card>

          <Card padding="md" className={styles.card}>
            <h2 className={styles.title}>Makers you brought</h2>
            {data.friends.length === 0 ? (
              <p className={styles.muted}>Nobody yet. Share your link with a maker you know.</p>
            ) : (
              <ul className={styles.friends}>
                {data.friends.map((friend) => (
                  <li key={`${friend.name}-${friend.joinedAt}`} className={styles.friend}>
                    <span className={styles.name}>{friend.name}</span>
                    <span className={styles.muted}>
                      Joined {formatDate(friend.joinedAt)} ·{" "}
                      {friend.rewarded
                        ? "Shop is live, you both got featured"
                        : `${Math.min(friend.liveListings, data.liveListingsForReward)} of ${data.liveListingsForReward} products on sale`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
