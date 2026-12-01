import Link from "next/link";
import clsx from "clsx";
import { Smartphone, Sparkles, Wrench, type LucideIcon } from "lucide-react";
import { NotifyForm } from "@/components/interest/NotifyForm";
import frost from "@/components/season/FrostBadge.module.css";
import { SoonTag } from "@/components/ui/SoonTag";
import type { ComingSoonLine } from "@/lib/coming-soon";
import { SEASON } from "@/lib/season";
import styles from "./ComingSoonCard.module.css";

const ICONS: Record<ComingSoonLine["icon"], LucideIcon> = {
  sparkles: Sparkles,
  wrench: Wrench,
  smartphone: Smartphone,
};

/**
 * One announced line — The Salt Magic, Home Services, the app — with its
 * own Notify me (2026-11-29). Used on the home page and `/coming-soon`; the
 * title links to the line's page, which says more where there is more.
 */
export function ComingSoonCard({
  line,
  headingLevel = "h3",
  className,
}: {
  line: ComingSoonLine;
  headingLevel?: "h2" | "h3";
  className?: string;
}) {
  const Icon = ICONS[line.icon];
  const Heading = headingLevel;
  return (
    <article className={clsx(styles.card, className)}>
      <div className={styles.head}>
        <span className={clsx(styles.mark, SEASON.theme === "winter" && frost.frost)} aria-hidden="true">
          <Icon size={22} strokeWidth={1.6} />
        </span>
        <SoonTag label="Coming soon" />
      </div>
      <Heading className={styles.title}>
        <Link href={line.href} className={styles.titleLink}>
          {line.title}
        </Link>
      </Heading>
      <p className={styles.body}>{line.blurb}</p>
      <NotifyForm topic={line.topic} />
    </article>
  );
}
