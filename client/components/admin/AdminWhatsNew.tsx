import Link from "next/link";
import { EyeOff } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { AdminPageHeader } from "./AdminPageHeader";
import { formatDate } from "@/lib/format";
import {
  ADMIN_WHATS_NEW,
  AUDIENCE_LABEL,
  LAST_RELEASED,
  SELLER_VISIBILITY_LABEL,
  isReleased,
} from "@/lib/admin-whats-new";
import styles from "./AdminWhatsNew.module.css";

/**
 * The admin panel's "What's new": every feature, newest first, with who it
 * is for, whether HomeKrafters can see it, and whether it is on the live
 * site yet. Static — the list is `lib/admin-whats-new.ts`.
 */
export function AdminWhatsNew() {
  const waiting = ADMIN_WHATS_NEW.filter((entry) => !isReleased(entry)).length;
  return (
    <div className={styles.wrap}>
      <AdminPageHeader
        title="What’s new"
        subtitle={`Everything added to Homekrafted, newest first. Last release to the live site: ${formatDate(LAST_RELEASED)}.${waiting > 0 ? ` ${waiting} ${waiting === 1 ? "item is" : "items are"} built and waiting for the next release.` : ""}`}
      />
      <ol className={styles.list}>
        {ADMIN_WHATS_NEW.map((entry) => {
          const live = isReleased(entry);
          return (
            <li key={entry.id}>
              <Card padding="md" className={styles.card}>
                <div className={styles.top}>
                  <time className={styles.date} dateTime={entry.date}>
                    {formatDate(entry.date)}
                  </time>
                  <span className={live ? styles.live : styles.waiting}>
                    {live ? "On the live site" : "Waiting for release"}
                  </span>
                </div>
                <h2 className={styles.title}>{entry.title}</h2>
                <p className={styles.summary}>{entry.summary}</p>
                <div className={styles.facts}>
                  <span>For: {entry.audience.map((who) => AUDIENCE_LABEL[who]).join(", ")}</span>
                  <span className={entry.sellers === "hidden" ? styles.hidden : undefined}>
                    {entry.sellers === "hidden" ? <EyeOff size={14} strokeWidth={1.8} aria-hidden="true" /> : null}
                    {SELLER_VISIBILITY_LABEL[entry.sellers]}
                  </span>
                </div>
                {entry.link ? (
                  <Link href={entry.link.href} className={styles.link}>
                    {entry.link.label}
                  </Link>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
