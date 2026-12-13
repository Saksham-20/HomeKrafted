"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, FieldGrid, Input, TextArea } from "@/components/portal/Field";
import { FormSection } from "@/components/portal/FormSection";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { AdminPageHeader } from "./AdminPageHeader";
import { CollectionsTabs } from "./CollectionsTabs";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiErrorMessage, getPlatformSettings, updatePlatformSettings } from "@/lib/api";
import { HOME_TEXT_LIMITS, isSitePath, type HomeContent, type HomePromoContent } from "@/lib/home-content";
import { SEASON } from "@/lib/season";
import styles from "./HomePromoEditorClient.module.css";

/**
 * `/admin/collections/promo` — the home page's words (2026-12-13).
 *
 * Saves `homeContent` through `PATCH /admin/settings`, which the home page
 * reads on its next render. This replaced an editor that wrote to an
 * in-memory mock the home page never read, and said "Saved — live on the
 * home page" while nothing had changed.
 *
 * Every field shows the season's default as its placeholder; leaving one
 * blank keeps the default. Pictures and the countdown dates stay in code
 * (`lib/season.ts`). The server re-checks every length and refuses any link
 * that is not a path on this site.
 */
type ShortKey = "heroTitle" | "launchTitle" | "launchCtaLabel" | "bestsellersTitle" | "justAddedTitle";
type LongKey = "heroBody" | "launchBody";

const PAGE_FIELDS: { key: ShortKey | LongKey; label: string; fallback: string; long?: boolean }[] = [
  { key: "heroTitle", label: "Hero headline", fallback: SEASON.hero.title },
  { key: "heroBody", label: "Hero sentence", fallback: SEASON.hero.body, long: true },
  { key: "launchTitle", label: "Launch banner title", fallback: SEASON.launch.title },
  { key: "launchCtaLabel", label: "Launch banner button", fallback: SEASON.launch.cta.label },
  { key: "launchBody", label: "Launch banner sentence", fallback: SEASON.launch.body, long: true },
  { key: "bestsellersTitle", label: "Bestsellers row title", fallback: SEASON.bestsellers.title },
  { key: "justAddedTitle", label: "“Just added” row title", fallback: SEASON.justAdded.title },
];

const PROMO_FIELDS: { key: keyof HomePromoContent; label: string; long?: boolean }[] = [
  { key: "eyebrow", label: "Eyebrow" },
  { key: "ctaLabel", label: "Button label" },
  { key: "title", label: "Title" },
  { key: "ctaHref", label: "Button link" },
  { key: "body", label: "Sentence", long: true },
];

function promoDefault(index: number, key: keyof HomePromoContent): string {
  const promo = SEASON.promos[index];
  if (key === "ctaLabel") return promo.cta.label;
  if (key === "ctaHref") return promo.cta.href;
  return promo[key] ?? "";
}

export function HomePromoEditorClient() {
  const { ready, role } = useAuth();
  const [content, setContent] = useState<HomeContent>({});
  const [initial, setInitial] = useState("{}");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!ready || role !== "admin") return;
    let cancelled = false;
    (async () => {
      const settings = await getPlatformSettings();
      if (cancelled) return;
      if (!settings) {
        setLoadError("Couldn't load the home page's words. Try again.");
      } else {
        const loaded = settings.homeContent ?? {};
        setContent(loaded);
        setInitial(JSON.stringify(loaded));
        setLoadError(null);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, role, reloadToken]);

  const dirty = JSON.stringify(content) !== initial;
  const promos = content.promos ?? [];
  const badLink = promos.findIndex((promo) => promo.ctaHref && !isSitePath(promo.ctaHref.trim()));

  function set(patch: Partial<HomeContent>) {
    setSaved(false);
    setContent((current) => ({ ...current, ...patch }));
  }

  function setPromo(index: number, key: keyof HomePromoContent, value: string) {
    const next = SEASON.promos.map((_, i) => ({ ...(promos[i] ?? {}) }));
    next[index][key] = value;
    set({ promos: next });
  }

  async function save() {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const after = await updatePlatformSettings({ homeContent: content });
      const stored = after?.homeContent ?? content;
      setContent(stored);
      setInitial(JSON.stringify(stored));
      setSaved(true);
    } catch (err) {
      setError(apiErrorMessage(err, "Couldn't save the home page. Try again."));
    } finally {
      setSaving(false);
    }
  }

  const header = (
    <AdminPageHeader
      title="Home page words"
      subtitle="Headlines, banner text and row titles on the home page. Leave a field blank to keep the season's wording, shown greyed in it."
    />
  );

  if (loadError) {
    return (
      <div>
        {header}
        <CollectionsTabs active="promo" />
        <Notice
          tone="danger"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoading(true);
                setLoadError(null);
                setReloadToken((n) => n + 1);
              }}
            >
              Retry
            </Button>
          }
        >
          {loadError}
        </Notice>
      </div>
    );
  }

  if (!ready || loading) {
    return (
      <div>
        {header}
        <CollectionsTabs active="promo" />
        <LoadingRows rows={3} />
      </div>
    );
  }

  return (
    <div>
      {header}
      <CollectionsTabs active="promo" />
      {error && <Notice tone="danger">{error}</Notice>}

      <div className={styles.list}>
        <FormSection
          id="home-page"
          title="Top of the page and the product rows"
          status={dirty ? { label: "Unsaved changes", tone: "todo" } : undefined}
        >
          <FieldGrid columns={2}>
            {PAGE_FIELDS.map((field) => (
              <Field key={field.key} label={field.label} span={field.long ? "full" : undefined}>
                {field.long ? (
                  <TextArea
                    value={content[field.key] ?? ""}
                    placeholder={field.fallback}
                    rows={2}
                    autoGrow
                    maxLength={HOME_TEXT_LIMITS.long}
                    onChange={(event) => set({ [field.key]: event.target.value })}
                  />
                ) : (
                  <Input
                    value={content[field.key] ?? ""}
                    placeholder={field.fallback}
                    maxLength={HOME_TEXT_LIMITS.short}
                    onChange={(event) => set({ [field.key]: event.target.value })}
                  />
                )}
              </Field>
            ))}
          </FieldGrid>
        </FormSection>

        {SEASON.promos.map((promo, index) => (
          <FormSection
            key={promo.title}
            id={`promo-${index}`}
            title={`Promo banner ${index + 1}`}
            description="The pair of picture banners halfway down the page."
          >
            <FieldGrid columns={2}>
              {PROMO_FIELDS.map((field) => (
                <Field
                  key={field.key}
                  label={field.label}
                  span={field.long ? "full" : undefined}
                  hint={field.key === "ctaHref" ? "A page on this site, starting with /, like /gifts." : undefined}
                  error={field.key === "ctaHref" && badLink === index ? "Use a page on this site, starting with /." : undefined}
                >
                  {field.long ? (
                    <TextArea
                      value={promos[index]?.[field.key] ?? ""}
                      placeholder={promoDefault(index, field.key)}
                      rows={2}
                      autoGrow
                      maxLength={HOME_TEXT_LIMITS.long}
                      onChange={(event) => setPromo(index, field.key, event.target.value)}
                    />
                  ) : (
                    <Input
                      value={promos[index]?.[field.key] ?? ""}
                      placeholder={promoDefault(index, field.key)}
                      maxLength={HOME_TEXT_LIMITS.short}
                      onChange={(event) => setPromo(index, field.key, event.target.value)}
                    />
                  )}
                </Field>
              ))}
            </FieldGrid>
          </FormSection>
        ))}

        <div className={styles.actions}>
          <Button variant="primary" size="sm" onClick={save} disabled={saving || !dirty || badLink >= 0}>
            {saving ? "Saving…" : "Save the home page"}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => set({ ...emptyContent() })} disabled={saving}>
            Back to the season&rsquo;s wording
          </Button>
          <a href="/" target="_blank" rel="noopener noreferrer">
            Open the home page
          </a>
          {saved && !dirty && (
            <span className={styles.savedNote} role="status">
              Saved — the home page shows it on its next load.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function emptyContent(): Required<Pick<HomeContent, ShortKey | LongKey>> & { promos: HomePromoContent[] } {
  return {
    heroTitle: "",
    heroBody: "",
    launchTitle: "",
    launchBody: "",
    launchCtaLabel: "",
    bestsellersTitle: "",
    justAddedTitle: "",
    promos: [],
  };
}
