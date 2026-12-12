import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import styles from "./AccountBackLink.module.css";

/**
 * "‹ Account" above an account page's title (2026-12-04).
 *
 * It replaced a mono "ACCOUNT" eyebrow on eight pages: on a desktop it is a
 * breadcrumb beside the sidebar, and on a phone — where the sidebar is gone
 * and the overview lists every section — it is the way back to that list.
 */
export function AccountBackLink() {
  return (
    <Link href="/account" className={styles.back}>
      <ChevronLeft size={17} strokeWidth={2} aria-hidden="true" />
      Account
    </Link>
  );
}
