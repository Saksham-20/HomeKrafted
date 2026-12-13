"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, FieldGrid, Input, Select, TextArea } from "@/components/portal/Field";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { AdminPageHeader } from "./AdminPageHeader";
import { CollectionsTabs } from "./CollectionsTabs";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiErrorMessage, getPlatformSettings, getVendors, updatePlatformSettings } from "@/lib/api";
import { MAKER_BLURB_MAX, mondayOf, parseMakerOfTheWeek, socialCaption } from "@/lib/maker-of-week";
import type { Vendor } from "@/lib/types";
import styles from "./MakerOfWeekClient.module.css";

const SITE = "https://homekrafted.in";

/**
 * "Maker of the week" (2026-12-13): one HomeKrafter leads the home page for
 * the week, and the same pick is the week's social post — the caption below
 * is ready to paste. Community makers (they brought other makers) are first
 * in line; the list marks nobody, the admin chooses.
 */
export function MakerOfWeekClient() {
  const { ready, role } = useAuth();
  const isAdmin = ready && role === "admin";

  const [vendors, setVendors] = useState<Vendor[] | null>(null);
  const [vendorId, setVendorId] = useState("");
  const [blurb, setBlurb] = useState("");
  const [weekOf, setWeekOf] = useState(mondayOf(new Date()));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let ignore = false;
    Promise.all([getVendors(), getPlatformSettings()])
      .then(([list, settings]) => {
        if (ignore) return;
        setVendors([...list].sort((a, b) => a.name.localeCompare(b.name)));
        const current = parseMakerOfTheWeek(settings?.makerOfTheWeek);
        if (current) {
          setVendorId(current.vendorId);
          setBlurb(current.blurb);
          setWeekOf(current.weekOf);
        }
      })
      .catch((err: unknown) => !ignore && setLoadError(apiErrorMessage(err, "We couldn’t load the makers.")));
    return () => {
      ignore = true;
    };
  }, [isAdmin]);

  const vendor = useMemo(() => vendors?.find((v) => v.id === vendorId), [vendors, vendorId]);
  const caption = vendor && blurb.trim() ? socialCaption(vendor.name, blurb, `${SITE}/storefront/${vendor.slug}`) : "";

  async function save(clear = false) {
    setSaving(true);
    setNotice(null);
    try {
      await updatePlatformSettings({ makerOfTheWeek: clear ? {} : { vendorId, blurb: blurb.trim(), weekOf } });
      if (clear) {
        setVendorId("");
        setBlurb("");
      }
      setNotice({
        tone: "success",
        text: clear ? "Cleared. The home page shows no Maker of the week." : `Saved. ${vendor?.name} leads the home page this week.`,
      });
    } catch (err) {
      setNotice({ tone: "danger", text: apiErrorMessage(err, "That didn’t save. Try again.") });
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <AdminPageHeader
        title="Maker of the week"
        subtitle="One HomeKrafter leads the home page each week, and the same pick is the week’s social post. Community makers, who brought other makers to Homekrafted, come first."
      />
      <CollectionsTabs active="maker" />

      {loadError ? (
        <Notice tone="danger">{loadError}</Notice>
      ) : !vendors ? (
        <LoadingRows rows={3} />
      ) : (
        <>
          <Card padding="md" className={styles.card}>
            <FieldGrid columns={2}>
              <Field label="Maker">
                <Select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                  <option value="">Choose a HomeKrafter</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Week of" hint="The Monday it starts.">
                <Input type="date" value={weekOf} onChange={(e) => setWeekOf(e.target.value)} />
              </Field>
              <Field
                label="A line or two about them"
                span="full"
                hint={`Shown on the home page under their name. ${blurb.length}/${MAKER_BLURB_MAX}`}
              >
                <TextArea
                  rows={3}
                  maxLength={MAKER_BLURB_MAX}
                  value={blurb}
                  onChange={(e) => setBlurb(e.target.value)}
                  placeholder="What they make, how, and why people love it."
                />
              </Field>
            </FieldGrid>
            {notice ? (
              <Notice tone={notice.tone} live>
                {notice.text}
              </Notice>
            ) : null}
            <div className={styles.actions}>
              <Button onClick={() => save()} disabled={saving || !vendorId || !blurb.trim() || !weekOf}>
                {saving ? "Saving…" : "Save"}
              </Button>
              <Button variant="secondary" onClick={() => save(true)} disabled={saving}>
                Clear
              </Button>
            </div>
          </Card>

          <Card padding="md" className={styles.card}>
            <h2 className={styles.title}>Social post</h2>
            {caption ? (
              <>
                <pre className={styles.caption}>{caption}</pre>
                <div className={styles.actions}>
                  <Button variant="secondary" onClick={copy}>
                    {copied ? "Copied" : "Copy caption"}
                  </Button>
                  {vendor ? (
                    <a className={styles.link} href={`/storefront/${vendor.slug}`} target="_blank" rel="noreferrer">
                      Open their shop for photos
                    </a>
                  ) : null}
                </div>
              </>
            ) : (
              <p className={styles.muted}>Choose a maker and write a line about them to get the caption.</p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
