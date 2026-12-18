"use client";

import { listingKindLabel, makerCopy } from "@/lib/sell/kind-copy";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { focusFirstError } from "@/components/portal/focus-first-error";
import { Button } from "@/components/ui/Button";
import { Combobox, type ComboboxOption } from "@/components/ui/Combobox";
import { PhotoUpload } from "@/components/ui/PhotoUpload";
import { Field, FieldGrid, Input, TextArea } from "@/components/portal/Field";
import { FormSection } from "@/components/portal/FormSection";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { SaveBar } from "@/components/portal/SaveBar";
import {
  EMPTY_LISTING_FORM,
  hasListingFormErrors,
  toSellerListingInput,
  validateListingForm,
  type ListingFormErrors,
  type ListingFormValues,
} from "@/lib/sell/listing-input";
import { FAMILY_FIELDS, resolveFamily } from "@/lib/sell/listing-families";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiErrorMessage, createProductAdmin, getAllSellers, getCategories } from "@/lib/api";
import type { Category, Seller } from "@/lib/types";
import { AdminPageHeader } from "./AdminPageHeader";
import styles from "./AdminBulkListingClient.module.css";

/**
 * `/admin/catalog/bulk` — type up several of one HomeKrafter's products on
 * one screen, from the photos and prices they sent over WhatsApp.
 *
 * The assisted-onboarding job `/admin/catalog/new` already does, minus the
 * twenty-field form per product. Every row is a full `ListingFormValues`
 * run through the same `validateListingForm` and `toSellerListingInput`
 * as the single form and posted to the same endpoint — this screen only
 * asks fewer questions, it never answers them differently. Anything it
 * does not ask (occasions, colours, more sizes) is added afterwards in the
 * full editor, which each saved row links to.
 */

/** The family questions that can block a save, in the order the row shows them. */
const REQUIRED_EXTRAS = [
  { key: "ingredients", label: "Ingredients", placeholder: "e.g. Wheat flour, jaggery, ghee" },
  { key: "shelfLife", label: "Shelf life", placeholder: "e.g. 3 weeks, unopened" },
  { key: "dimensions", label: "Size", placeholder: "e.g. 15 × 10 × 5 cm" },
  { key: "material", label: "Material", placeholder: "e.g. 100% cotton yarn" },
] as const;

interface BulkRow {
  key: number;
  values: ListingFormValues;
  errors: ListingFormErrors;
  /** The server refused this row — shown on it, the rest still save. */
  serverError?: string;
  /** Created: the row is done and is skipped by every later save. */
  savedId?: string;
}

let nextKey = 1;

/** A fresh row. Copies the shelf of the row before, since one maker's products usually share one. */
function newRow(previous?: ListingFormValues): BulkRow {
  return {
    key: nextKey++,
    errors: {},
    values: {
      ...EMPTY_LISTING_FORM,
      categoryId: previous?.categoryId ?? "",
      kind: previous?.kind ?? EMPTY_LISTING_FORM.kind,
      shippingScope: previous?.shippingScope ?? EMPTY_LISTING_FORM.shippingScope,
      // One size called "One" — most handmade pieces come in one. The full
      // editor adds more.
      weightRows: [{ label: "One", colour: "", price: "", mrp: "", stock: "" }],
    },
  };
}

const fieldId = (row: BulkRow, field: string) => `bulk-${row.key}-${field}`;

export function AdminBulkListingClient() {
  const { ready, role } = useAuth();

  const [categories, setCategories] = useState<Category[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [vendorId, setVendorId] = useState("");
  const [rows, setRows] = useState<BulkRow[]>(() => [newRow()]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!ready || role !== "admin") return;
    let cancelled = false;
    (async () => {
      try {
        const [cats, sellerPage] = await Promise.all([getCategories(), getAllSellers()]);
        if (cancelled) return;
        setCategories(cats);
        setSellers(sellerPage.items);
        setLoadError(null);
      } catch (caught) {
        if (cancelled) return;
        setLoadError(apiErrorMessage(caught, "Couldn't load the HomeKrafters and shelves. Try again."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, role, reloadToken]);

  // A bulk listing is always somebody's: the platform's own products go
  // through `/admin/catalog/new`, one at a time.
  const vendorOptions = useMemo<ComboboxOption[]>(
    () =>
      sellers.map((seller) => ({
        value: seller.vendorId,
        label: seller.displayName,
        hint: [makerCopy(seller.specialties).label, seller.status === "approved" ? undefined : seller.status].filter(Boolean).join(" · ") || undefined,
      })),
    [sellers],
  );
  const vendorName = vendorOptions.find((o) => o.value === vendorId)?.label;

  // Same labels as `ListingForm`'s shelf picker.
  const categoryOptions = useMemo<ComboboxOption[]>(() => {
    const nameById = new Map(categories.map((c) => [c.id, c.name]));
    return categories.map((c) => {
      const parentName = c.parentId ? nameById.get(c.parentId) : undefined;
      return {
        value: c.id,
        label: parentName ? `${parentName} › ${c.name}` : c.name,
        hint: (c.group ?? "food") === "craft" ? "Handcrafted Gifts" : "Homemade Food",
      };
    });
  }, [categories]);

  function familyOf(values: ListingFormValues) {
    return resolveFamily({
      kind: values.kind,
      categorySlug: categories.find((c) => c.id === values.categoryId)?.slug,
    });
  }

  function updateRow(key: number, patch: Partial<ListingFormValues>) {
    setRows((current) =>
      current.map((row) => {
        if (row.key !== key) return row;
        const values = { ...row.values, ...patch };
        // Re-check as they type once a save has flagged this row.
        const errors = hasListingFormErrors(row.errors) ? rowErrors(values) : row.errors;
        return { ...row, values, errors, serverError: undefined };
      }),
    );
  }

  /** `ListingForm#setCategory`: the shelf decides food or gift, and gifts are posted. */
  function setCategory(key: number, categoryId: string) {
    const chosen = categories.find((c) => c.id === categoryId);
    const row = rows.find((r) => r.key === key);
    const kind = chosen ? chosen.group ?? "food" : row?.values.kind ?? "food";
    updateRow(key, {
      categoryId,
      kind,
      shippingScope: kind === "craft" ? "national" : row?.values.kind === "craft" ? "local" : row?.values.shippingScope ?? "local",
      // Days to make is only asked of gifts; a switch to food drops it.
      ...(kind !== row?.values.kind ? { fulfilment: "" as const, prepTimeMins: "" } : {}),
    });
  }

  function setPrice(key: number, values: ListingFormValues, patch: { price?: string; stock?: string }) {
    updateRow(key, { weightRows: [{ ...values.weightRows[0], ...patch }] });
  }

  /** The single form's rules, plus a price: a ₹0 listing is a typo here, never intended. */
  function rowErrors(values: ListingFormValues): ListingFormErrors {
    const errors = validateListingForm(values, familyOf(values));
    if (!(Number(values.weightRows[0]?.price) > 0)) {
      errors.weightRows = { ...(errors.weightRows ?? {}), 0: "Give the price." };
    }
    return errors;
  }

  const pending = rows.filter((row) => !row.savedId);
  const savedCount = rows.length - pending.length;

  async function handleSave() {
    if (!vendorId) {
      setError("Pick whose storefront these go on first.");
      focusFirstError("bulk-vendor");
      return;
    }
    const checked = rows.map((row) => (row.savedId ? row : { ...row, errors: rowErrors(row.values) }));
    const firstBad = checked.find((row) => !row.savedId && hasListingFormErrors(row.errors));
    if (firstBad) {
      setRows(checked);
      const bad = checked.filter((row) => !row.savedId && hasListingFormErrors(row.errors)).length;
      setError(
        bad === 1
          ? "One product needs fixing — we have taken you to it."
          : `${bad} products need fixing — we have taken you to the first.`,
      );
      focusFirstError(fieldId(firstBad, "card"));
      return;
    }

    setError(undefined);
    setSaving(true);
    // One at a time, so a refusal lands on its own row and a retry only
    // sends what is still unsaved — never a duplicate of what went through.
    let failed = 0;
    for (const row of checked) {
      if (row.savedId) continue;
      try {
        const product = await createProductAdmin({ ...toSellerListingInput(row.values, familyOf(row.values)), vendorId });
        setRows((current) =>
          current.map((r) => (r.key === row.key ? { ...r, savedId: product.id, serverError: undefined } : r)),
        );
      } catch (caught) {
        failed += 1;
        const message = apiErrorMessage(caught, "Couldn't create this listing.");
        setRows((current) => current.map((r) => (r.key === row.key ? { ...r, serverError: message } : r)));
      }
    }
    setSaving(false);
    if (failed > 0) {
      setError(
        failed === 1
          ? "One listing wasn't created — the reason is on it. The rest are live."
          : `${failed} listings weren't created — the reason is on each. The rest are live.`,
      );
    }
  }

  const header = (
    <AdminPageHeader
      back={{ href: "/admin/catalog", label: "Catalog" }}
      title="Add several listings"
      subtitle="For one HomeKrafter, from the photos and prices they sent. Each goes live straight away — you are the review."
    />
  );

  if (loadError) {
    return (
      <div>
        {header}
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
        <LoadingRows rows={3} />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {header}

      <FormSection
        id="bulk-vendor"
        title="Whose storefront"
        description="Every product on this page lists on their storefront — their reviews, their followers, their payout."
        status={vendorName ? { label: vendorName, tone: "neutral" } : undefined}
      >
        <Combobox
          label="Whose storefront"
          value={vendorId ? [vendorId] : []}
          onChange={(next) => setVendorId(next[0] ?? "")}
          options={vendorOptions}
          placeholder="Search HomeKrafters…"
          emptyMessage="No HomeKrafter by that name."
          disabled={saving || savedCount > 0}
          hint={savedCount > 0 ? "Some are already listed here — start a new page for another HomeKrafter." : undefined}
        />
      </FormSection>

      {savedCount > 0 && pending.length === 0 ? (
        <Notice tone="success">
          {savedCount === 1 ? "1 listing is live" : `${savedCount} listings are live`} on {vendorName}&apos;s storefront.{" "}
          <Link href="/admin/catalog">Back to the catalog</Link>
        </Notice>
      ) : null}

      {rows.map((row, index) => {
        const { values, errors } = row;
        const title = values.name.trim() || `${listingKindLabel(values.categoryId ? values.kind : undefined)} ${index + 1}`;

        if (row.savedId) {
          return (
            <div key={row.key} className={styles.savedRow}>
              <span>
                <strong>{title}</strong> · {listingKindLabel(values.kind)} · Live
              </span>
              <Link href={`/admin/catalog/${row.savedId}`}>Add more details</Link>
            </div>
          );
        }

        const required = new Set<string>(FAMILY_FIELDS[familyOf(values)].required);
        // Nothing until a shelf is picked — the empty row's food default would ask a candle for ingredients.
        const extras = values.categoryId ? REQUIRED_EXTRAS.filter((extra) => required.has(extra.key)) : [];
        const isCraft = values.kind === "craft";

        return (
          <FormSection
            key={row.key}
            id={fieldId(row, "card")}
            title={title}
            description={values.categoryId ? listingKindLabel(values.kind) : "Choose a food or gift shelf to see the relevant fields."}
            status={row.serverError || hasListingFormErrors(errors) ? { label: "Needs fixing", tone: "todo" } : undefined}
            actions={
              rows.length > 1 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={saving}
                  onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                >
                  <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
                  Remove
                </Button>
              ) : undefined
            }
          >
            {row.serverError ? <Notice tone="danger">{row.serverError}</Notice> : null}
            <PhotoUpload
              photos={values.imagePaths}
              onChange={(photos) => updateRow(row.key, { imagePaths: photos })}
              purpose="listing"
              label="Add a photo"
              disabled={saving}
            />
            <FieldGrid>
              <Field label={values.categoryId ? isCraft ? "Gift name" : "Food listing name" : "Listing name"} error={errors.name} id={fieldId(row, "name")}>
                <Input
                  value={values.name}
                  onChange={(e) => updateRow(row.key, { name: e.target.value })}
                  placeholder={values.categoryId ? isCraft ? "e.g. Crochet sunflower bouquet" : "e.g. Homemade mango pickle" : "Enter the listing name"}
                />
              </Field>
              <Field label="Category" error={errors.categoryId} labelAsText id={fieldId(row, "category")}>
                <Combobox
                  label="Category"
                  hideLabel
                  value={values.categoryId ? [values.categoryId] : []}
                  onChange={(next) => setCategory(row.key, next[0] ?? "")}
                  options={categoryOptions}
                  placeholder="Search shelves…"
                  emptyMessage="No shelf by that name."
                />
              </Field>
            </FieldGrid>
            <FieldGrid columns={3}>
              <Field
                label="Maker's price (₹)"
                hint="What the HomeKrafter asked for"
                error={errors.weightRows?.[0]}
                id={fieldId(row, "price")}
              >
                <Input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  affixStart="₹"
                  value={values.weightRows[0]?.price ?? ""}
                  onChange={(e) => setPrice(row.key, values, { price: e.target.value })}
                />
              </Field>
              <Field label={values.categoryId ? isCraft ? "Gifts available" : "Portions or packs available" : "Quantity available"} hint="Blank means 10" id={fieldId(row, "stock")}>
                <Input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={values.weightRows[0]?.stock ?? ""}
                  onChange={(e) => setPrice(row.key, values, { stock: e.target.value })}
                />
              </Field>
              {values.categoryId ? (
                <Field
                  label={isCraft ? "Days to make and ship" : "Minutes to prepare"}
                  optional
                  hint={isCraft ? "For gifts made to order" : "For food prepared to order"}
                  error={errors.prepTimeMins}
                  id={fieldId(row, "prep")}
                >
                  <Input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={values.prepTimeMins}
                    onChange={(e) =>
                      updateRow(row.key, {
                        prepTimeMins: e.target.value,
                        fulfilment: e.target.value.trim() ? "made_to_order" : "",
                      })
                    }
                  />
                </Field>
              ) : null}
            </FieldGrid>
            <Field label="Description" error={errors.description} id={fieldId(row, "description")}>
              <TextArea
                autoGrow
                rows={2}
                value={values.description}
                onChange={(e) => updateRow(row.key, { description: e.target.value })}
                placeholder={values.categoryId ? isCraft ? "Describe the gift, its materials and finish." : "Describe the food, its flavour and how it’s made." : "A sentence or two in the maker’s words."}
              />
            </Field>
            {extras.length > 0 ? (
              <FieldGrid>
                {extras.map((extra) => (
                  <Field key={extra.key} label={extra.label} error={errors[extra.key]} id={fieldId(row, extra.key)}>
                    <Input
                      value={values[extra.key]}
                      onChange={(e) => updateRow(row.key, { [extra.key]: e.target.value })}
                      placeholder={extra.placeholder}
                    />
                  </Field>
                ))}
              </FieldGrid>
            ) : null}
          </FormSection>
        );
      })}

      <div className={styles.addRow}>
        <Button
          variant="secondary"
          size="sm"
          disabled={saving}
          onClick={() => setRows((current) => [...current, newRow(current[current.length - 1]?.values)])}
        >
          <Plus size={15} strokeWidth={2} aria-hidden="true" />
          Add another product
        </Button>
      </div>

      {pending.length > 0 ? (
        <SaveBar
          dirty
          alwaysEnabled
          saving={saving}
          error={error}
          onSave={() => void handleSave()}
          saveLabel={
            pending.length === 1
              ? `Create 1 listing${vendorName ? ` for ${vendorName}` : ""}`
              : `Create ${pending.length} listings${vendorName ? ` for ${vendorName}` : ""}`
          }
          savingLabel="Creating…"
        />
      ) : null}
    </div>
  );
}
