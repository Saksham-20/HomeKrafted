/**
 * Where the buyer is, and the four ways we can come to know it.
 *
 * A fork of `client/lib/location/LocationContext.tsx`, not an import —
 * the web one is a `"use client"` React provider over `localStorage` and
 * a cookie, and it is in `shared-boundary.spec.ts`'s WEB_ONLY registry
 * for exactly that reason. What is ported is the **behaviour**, and three
 * pieces of it are easy to get wrong by reading the web file quickly.
 *
 * **1. Location is never a gate.** No coordinates means the API returns
 * the *full* catalogue and the screen says so. Most people decline a
 * location prompt; somebody who declines must still be able to shop. The
 * prompt therefore has a manual area picker behind it and a first-class
 * "Not now", and neither path can leave a screen empty.
 *
 * **2. `dismiss()` preserves what is already stored.** It looks like it
 * should clear the location — it does not, and the web code is subtle
 * about it: it spreads the stored record and forces `asked: true` alone.
 * Only the two GPS failure branches and `clear()` write `source: "none"`.
 * A port that "simplified" dismiss into `{ source: "none", asked: true }`
 * would wipe a buyer's chosen area every time they closed the prompt —
 * silently, and only for people who had already answered it once.
 *
 * **3. `clear()` sets `asked: false`, and that is the point.** It is the
 * "change area" affordance, so the next thing the buyer sees is the
 * question again rather than nothing.
 *
 * What is deliberately *not* ported: the `hk_loc` cookie and the
 * `router.refresh()` that follows a move. Both exist because `/shop`,
 * `/snacks`, `/gifts`, `/hamper`, `/search` and `/meal-plans` read the
 * cookie during their **server** render — six of them, not the two that
 * render a location bar — and a React state change cannot reach a server
 * component. There is no server render here: `coords` goes into the
 * TanStack Query key, so a move refetches every location-dependent query
 * by itself and cannot leave a grid showing the previous area's listings
 * under a header naming the new one. That failure mode is the reason the
 * web needs `router.refresh()`; removing the cookie removes the bug with
 * it.
 *
 * Storage is `AsyncStorage`, not SecureStore. A tricity area centroid is
 * a ~1 km coarse hint the buyer chose and the header prints back to them;
 * SecureStore is for the tokens. See `src/platform/session.ts`.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  areaById,
  areasByCity,
  nearestArea,
  TRICITY_AREAS,
  type Coords,
  type TricityArea,
} from "@shared/geo";

import { reportError } from "@/platform/reporter";

const STORAGE_KEY = "hk_location_v1";

/**
 * How we came to know. Worth distinguishing because a GPS fix and a
 * hand-picked sector deserve different copy — "Using your location"
 * against "Delivering to Sector 35".
 */
export type LocationSource = "gps" | "area" | "none";

interface StoredLocation {
  source: LocationSource;
  areaId?: string;
  lat?: number;
  lng?: number;
  /** Set once the buyer has answered either way, so we stop asking. */
  asked: boolean;
}

export interface LocationValue {
  /** Buyer coordinates, or undefined when we genuinely do not know. */
  coords?: Coords;
  /** The area shown as their location, when there is one. */
  area?: TricityArea;
  source: LocationSource;
  /** True once the stored record has been read. Until then, render nothing that depends on it. */
  ready: boolean;
  /** Have we already asked? Drives whether the opening prompt shows. */
  asked: boolean;
  /** A permission request is in flight. */
  locating: boolean;
  /** Set when the OS refused or the fix failed, for inline copy. */
  error?: string;
  /** Ask the OS for a fix. Resolves either way — never throws at the caller. */
  requestDeviceLocation: () => Promise<boolean>;
  /** Pick a tricity area by hand — the fallback, and a first-class answer. */
  setArea: (areaId: string) => void;
  /** Close the prompt without choosing. Keeps whatever was already stored. */
  dismiss: () => void;
  /** Forget the stored location and ask again — the "change area" affordance. */
  clear: () => void;
  areas: TricityArea[];
  areaGroups: { city: string; areas: TricityArea[] }[];
}

const LocationContext = createContext<LocationValue | undefined>(undefined);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<StoredLocation | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (live && raw) setStored(JSON.parse(raw) as StoredLocation);
      } catch (cause) {
        // A corrupt or unreadable record is "we do not know where you
        // are", which is a state every screen already handles. It is not
        // a reason to hold the app on a splash screen.
        reportError(cause, { where: "location.hydrate" });
      } finally {
        if (live) setReady(true);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const persist = useCallback((next: StoredLocation) => {
    setStored(next);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch((cause: unknown) => {
      // The choice still applies to this session — it is in React state
      // above, and every query keys off it. What is lost is remembering
      // it next launch, which is worth a report and not a message.
      reportError(cause, { where: "location.persist" });
    });
  }, []);

  const requestDeviceLocation = useCallback(async (): Promise<boolean> => {
    setLocating(true);
    setError(undefined);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== Location.PermissionStatus.GRANTED) {
        // Denied, restricted, or dismissed — all the same to us. Fall
        // through to the picker rather than dead-ending, and never send
        // anybody to Settings: picking a sector is a complete answer.
        setError("We could not get your location. Pick your area instead.");
        persist({ source: "none", asked: true });
        return false;
      }
      const fix = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const coords = { lat: fix.coords.latitude, lng: fix.coords.longitude };
      // Label the raw fix with the nearest known area, so the header can
      // say a place name rather than a pair of decimals.
      const near = nearestArea(coords);
      persist({ source: "gps", lat: coords.lat, lng: coords.lng, areaId: near.id, asked: true });
      return true;
    } catch (cause) {
      reportError(cause, { where: "location.request" });
      setError("We could not get your location. Pick your area instead.");
      persist({ source: "none", asked: true });
      return false;
    } finally {
      setLocating(false);
    }
  }, [persist]);

  const setArea = useCallback(
    (areaId: string) => {
      const area = areaById(areaId);
      if (!area) return;
      setError(undefined);
      persist({ source: "area", areaId: area.id, lat: area.lat, lng: area.lng, asked: true });
    },
    [persist],
  );

  const dismiss = useCallback(() => {
    // Spread first. See the note at the top of this file: forcing
    // `source: "none"` here erases an area the buyer picked earlier, and
    // does it only to people who had already answered.
    persist({ ...(stored ?? { source: "none" }), source: stored?.source ?? "none", asked: true });
  }, [persist, stored]);

  const clear = useCallback(() => {
    setError(undefined);
    persist({ source: "none", asked: false });
  }, [persist]);

  const value = useMemo<LocationValue>(() => {
    const coords =
      stored?.lat !== undefined && stored?.lng !== undefined
        ? { lat: stored.lat, lng: stored.lng }
        : undefined;
    return {
      coords,
      area: stored?.areaId ? areaById(stored.areaId) : undefined,
      source: stored?.source ?? "none",
      ready,
      asked: stored?.asked ?? false,
      locating,
      error,
      requestDeviceLocation,
      setArea,
      dismiss,
      clear,
      areas: TRICITY_AREAS,
      areaGroups: areasByCity(),
    };
  }, [stored, ready, locating, error, requestDeviceLocation, setArea, dismiss, clear]);

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationValue {
  const value = useContext(LocationContext);
  if (!value) throw new Error("useLocation must be used inside <LocationProvider>");
  return value;
}

/**
 * The `lat`/`lng` a catalogue query should carry, or `undefined`.
 *
 * Every browse fetch takes these and every one of them must degrade to
 * the full catalogue without them — the API returns everything when it is
 * given nothing, and that is the contract, not a fallback. Reading them
 * through one function is what stops a screen inventing
 * `TRICITY_CENTRE` as a default: the web tried that once, and it planted
 * an out-of-area vendor at Chandigarh's exact centre.
 */
export function useBuyerCoords(): Coords | undefined {
  return useLocation().coords;
}
