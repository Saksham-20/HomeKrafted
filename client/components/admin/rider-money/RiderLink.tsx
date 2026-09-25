import Link from "next/link";
import { riderRefName, shortRiderId } from "@/lib/admin-rider-money/copy";
import { telHref } from "@/lib/admin-riders/rider-facts";
import type { AdminRiderRef } from "@/lib/types/rider-money";
import styles from "./RiderMoney.module.css";

/**
 * Who a row is about: the rider's name and the end of their id, as one link to
 * their record (`/admin/riders/:id`).
 *
 * Since round 2 (contract S-3) the list mappers send the rider's name and
 * phone, so a row leads with a person. The eight-character id stays beside the
 * name — the thing that tells two riders called Ravi apart, and something an
 * admin can read out — and stands alone for a server that sent no rider. The
 * record it links to holds the bank / UPI details and the cash balance, and
 * needs the Riders section: an admin who has only Wallet & payouts sees the
 * link and gets a refusal there, the courtesy-not-a-gate rule of the admin nav.
 */
export function RiderLink({ riderId, rider }: { riderId: string; rider?: AdminRiderRef | null }) {
  const name = riderRefName(rider);
  return (
    <Link href={`/admin/riders/${encodeURIComponent(riderId)}`} className={styles.riderLink} title={`Rider ${riderId}`}>
      {name ? `${name} ` : "Rider "}
      <span className={styles.mono}>{shortRiderId(riderId)}</span>
    </Link>
  );
}

/**
 * The rider's phone as a `tel:` link, so an admin on a phone taps to call a
 * rider about a UTR or a payout. A value that is not dialable is printed as
 * text; no phone renders nothing. It is a paragraph of its own under the name
 * — the name link is the row's heading, and a phone link inside it would be
 * two targets in one.
 */
export function RiderPhone({ rider }: { rider?: AdminRiderRef | null }) {
  const phone = rider?.phone?.trim();
  if (!phone) return null;
  const href = telHref(phone);
  return (
    <p className={styles.meta}>
      {href ? (
        <a href={href} className={styles.phoneLink}>
          {phone}
        </a>
      ) : (
        phone
      )}
    </p>
  );
}
