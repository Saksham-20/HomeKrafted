"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/portal/Field";
import { LoadingRows } from "@/components/portal/LoadingRows";
import { Notice } from "@/components/portal/Notice";
import { listApprovedRiders, reassignDelivery } from "@/lib/api/admin-deliveries";
import { apiErrorMessage } from "@/lib/api/errors";
import { ApiError } from "@/lib/api/http";
import { SEARCH_SETTLE_MS } from "@/lib/admin-riders/riders-queue";
import { reassignSentence } from "@/lib/fleet/delivery-copy";
import { pickerRiders, riderDetailLine, riderName, widerSearchTerm } from "@/lib/fleet/delivery-reassign";
import { canReturnToQueue } from "@/lib/fleet/delivery-status";
import type { AdminDeliveryDetail, AdminRiderPickerPage, AdminRiderPickerRow } from "@/lib/types/rider-fleet";
import { isForbiddenError } from "./fleet-errors";
import styles from "./ReassignPanel.module.css";

/** The radio value for "no rider — back in the queue". Not a rider id, which are cuids. */
const QUEUE = "__queue__";

type RidersState =
  | { state: "loading" }
  | { state: "ready"; page: AdminRiderPickerPage }
  | { state: "error"; message: string; forbidden: boolean };

/** What the server said to a typed term, kept with the term so a superseded answer is never shown for a newer one. */
type FoundState =
  | { term: string; state: "loading" }
  | { term: string; state: "ready"; items: AdminRiderPickerRow[] }
  | { term: string; state: "error"; message: string };

export interface ReassignPanelProps {
  delivery: AdminDeliveryDetail;
  /** `message` is the outcome sentence for the page's live region. */
  onDone: (updated: AdminDeliveryDetail, message: string) => void;
  onClose: () => void;
  /** Offered beside a 409 ("this delivery has already moved on"): the page is stale, and re-reading it is the way forward. */
  onReload: () => void;
}

/**
 * Hands a delivery to a named, approved rider — or puts it back in the queue.
 *
 * **The server's two behaviours are two choices, and the sentence changes
 * with the choice** (`reassignSentence`): a named rider is assigned directly
 * and is *not asked* (the job goes straight to `accepted`), and "back in the
 * queue" withdraws the offer and lets dispatch re-offer it — which happens only
 * while automatic dispatch is on. The button sits under that sentence, in a
 * live region, so the words follow the selection.
 *
 * **Search reaches past the first page.** The picker fetches the first 100
 * approved riders once and filters them as you type (name, phone, zone,
 * vehicle). When there are more approved riders than that, a typed name or
 * phone number is *also* sent to the server (`GET /admin/riders?status=approved&q=`,
 * debounced) and the matches are merged in — so a rider outside the first
 * hundred is found instead of reported as not approved. The server's `q` reads
 * name, phone and id prefix only, so a zone or a vehicle still matches just the
 * riders already listed, and the hint says so. The rider who holds the
 * delivery now is listed but cannot be chosen.
 *
 * A refusal ("That is not an approved rider", "This delivery has already
 * moved on") is shown as the server wrote it.
 */
export function ReassignPanel({ delivery, onDone, onClose, onReload }: ReassignPanelProps) {
  const [riders, setRiders] = useState<RidersState>({ state: "loading" });
  const [reloadToken, setReloadToken] = useState(0);
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  // The row that was ticked, kept whole: a rider found by the server search is
  // not in the loaded page, and must stay chosen when the search box changes.
  const [picked, setPicked] = useState<AdminRiderPickerRow | null>(null);
  const [found, setFound] = useState<FoundState | null>(null);
  const [searchRetry, setSearchRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let ignore = false;
    listApprovedRiders()
      .then((page) => {
        if (!ignore) setRiders({ state: "ready", page });
      })
      .catch((err: unknown) => {
        if (ignore) return;
        setRiders({
          state: "error",
          message: apiErrorMessage(err, "We could not load the riders."),
          forbidden: isForbiddenError(err),
        });
      });
    return () => {
      ignore = true;
    };
  }, [reloadToken]);

  const heldPage = riders.state === "ready" ? riders.page : undefined;
  const term = widerSearchTerm(heldPage, query);

  // The wider search: one request per pause in typing, and a newer term (or
  // leaving the box) cancels the one in flight. Nothing is set synchronously —
  // `found` is read below only while its term is still the current one.
  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setFound({ term, state: "loading" });
      listApprovedRiders({ q: term, signal: controller.signal })
        .then((page) => {
          if (!controller.signal.aborted) setFound({ term, state: "ready", items: page.items });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setFound({ term, state: "error", message: apiErrorMessage(err, "The wider search did not go through.") });
        });
    }, SEARCH_SETTLE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [term, searchRetry]);

  const canQueue = canReturnToQueue(delivery.status);
  const currentRiderId = delivery.rider?.id;
  const all = heldPage ? heldPage.items : [];
  const partial = heldPage !== undefined && heldPage.total > heldPage.items.length;
  const currentFound = term && found && found.term === term ? found : null;
  const searchingWider = term !== undefined && (currentFound === null || currentFound.state === "loading");
  const shown = pickerRiders(all, currentFound?.state === "ready" ? currentFound.items : [], query);
  const chosen = choice && choice !== QUEUE && picked?.id === choice ? picked : undefined;

  const sentence =
    choice === QUEUE
      ? reassignSentence({ currentRiderName: delivery.rider?.name })
      : chosen
        ? reassignSentence({ riderName: riderName(chosen), currentRiderName: delivery.rider?.name })
        : null;
  const confirmLabel = choice === QUEUE ? "Put back in the queue" : chosen ? `Assign to ${riderName(chosen)}` : "Assign";

  async function handleConfirm() {
    if (!choice) return;
    setBusy(true);
    setError(null);
    setStale(false);
    try {
      const updated = await reassignDelivery(delivery.id, choice === QUEUE ? undefined : choice);
      onDone(updated, choice === QUEUE ? "The delivery is back in the queue." : `The delivery is assigned to ${chosen ? riderName(chosen) : "the rider"}.`);
    } catch (err) {
      setError(apiErrorMessage(err, "The delivery could not be reassigned. Try again."));
      setStale(err instanceof ApiError && err.status === 409);
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setRiders({ state: "loading" });
    setReloadToken((n) => n + 1);
  }

  function retrySearch() {
    setFound(null);
    setSearchRetry((n) => n + 1);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !busy) onClose();
  }

  return (
    <div className={styles.panel} onKeyDown={handleKeyDown}>
      <Field
        label="Find a rider"
        hint={
          partial
            ? "Search the approved riders by name or phone number. A zone or a vehicle only matches the riders listed below."
            : "Search the approved riders by name, phone, zone or vehicle."
        }
      >
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
          autoFocus
        />
      </Field>

      {riders.state === "loading" ? <LoadingRows rows={3} label="Loading riders…" /> : null}

      {riders.state === "error" ? (
        riders.forbidden ? (
          <Notice tone="warning" title="Riders are not part of your access">
            {riders.message}
          </Notice>
        ) : (
          <Notice
            tone="danger"
            title="The riders did not load"
            actions={
              <Button size="sm" variant="secondary" onClick={retry}>
                Try again
              </Button>
            }
          >
            {riders.message}
          </Notice>
        )
      ) : null}

      {partial && heldPage ? (
        <Notice tone="info" title="Only part of the rider list is loaded">
          {heldPage.total} riders are approved and this list holds the first {heldPage.items.length}. A name or phone
          number you type is searched across all of them.
        </Notice>
      ) : null}

      {currentFound?.state === "error" ? (
        <Notice
          tone="warning"
          title="The wider search did not go through"
          actions={
            <Button size="sm" variant="secondary" onClick={retrySearch}>
              Try again
            </Button>
          }
        >
          {currentFound.message} Only the riders already loaded are listed.
        </Notice>
      ) : null}

      {riders.state === "ready" || canQueue ? (
        <fieldset className={styles.choices}>
          <legend className={styles.legend}>Who should take this delivery?</legend>
          <div className={styles.list}>
            {canQueue ? (
              <label className={styles.option}>
                <input
                  type="radio"
                  name="reassign-choice"
                  className={styles.radio}
                  checked={choice === QUEUE}
                  onChange={() => {
                    setChoice(QUEUE);
                    setPicked(null);
                  }}
                  disabled={busy}
                />
                <span className={styles.optionText}>
                  <span className={styles.optionName}>Nobody — put it back in the queue</span>
                  <span className={styles.optionMeta}>Takes it off the current rider and withdraws any offer.</span>
                </span>
              </label>
            ) : null}

            {searchingWider ? (
              <p className={styles.none} role="status">
                Searching all approved riders…
              </p>
            ) : null}

            {riders.state === "ready" && shown.length === 0 && !searchingWider ? (
              <p className={styles.none}>{all.length === 0 && !partial ? "No rider is approved yet." : "No approved rider matches that."}</p>
            ) : null}

            {shown.map((rider) => {
              const holdsIt = rider.id === currentRiderId;
              return (
                <label key={rider.id} className={styles.option}>
                  <input
                    type="radio"
                    name="reassign-choice"
                    className={styles.radio}
                    checked={choice === rider.id}
                    onChange={() => {
                      setChoice(rider.id);
                      setPicked(rider);
                    }}
                    disabled={busy || holdsIt}
                  />
                  <span className={styles.optionText}>
                    <span className={styles.optionName}>
                      {riderName(rider)}
                      {holdsIt ? " — has it now" : ""}
                    </span>
                    {riderDetailLine(rider) ? <span className={styles.optionMeta}>{riderDetailLine(rider)}</span> : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      {/* Live, so the sentence is read out as the selection changes what the button will do. */}
      <div aria-live="polite">
        {sentence ? <p className={styles.sentence}>{sentence}</p> : <p className={styles.hint}>Choose who should take it.</p>}
      </div>

      {error ? (
        <Notice
          tone="danger"
          actions={
            stale ? (
              <Button size="sm" variant="secondary" onClick={onReload}>
                Reload this delivery
              </Button>
            ) : undefined
          }
        >
          {error}
        </Notice>
      ) : null}

      <div className={styles.actions}>
        <Button size="sm" disabled={busy || !choice} onClick={handleConfirm}>
          {busy ? "Working…" : confirmLabel}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onClose}>
          Back
        </Button>
      </div>
    </div>
  );
}
