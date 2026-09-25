/**
 * `useT()` — the app's own display language, separate from the phone's OS
 * locale and from `Rider.languages` (the "languages you speak" onboarding
 * field, which is about talking to a customer, not about this UI).
 *
 * Persisted so a rider who picked हिन्दी does not see English again on
 * the next cold start; falls back to English for any key not yet
 * translated in the chosen language, never a blank string.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { STRINGS, type StringKey } from "./strings";

export type { StringKey };

export type Language = "en" | "hi" | "pa";

export const LANGUAGES: { code: Language; label: string; nativeLabel: string }[] = [
  { code: "en", label: "English", nativeLabel: "English" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी" },
  { code: "pa", label: "Punjabi", nativeLabel: "ਪੰਜਾਬੀ" },
];

const STORAGE_KEY = "hkr_language_v1";
const DEFAULT_LANGUAGE: Language = "en";

function isLanguage(value: string | null): value is Language {
  return value === "en" || value === "hi" || value === "pa";
}

/**
 * Pure — a key with no entry in `lang` falls back to `en`, never a blank
 * string. Exported so it is directly unit-testable without mounting a
 * provider.
 *
 * The cast is needed, not stylistic: `STRINGS` is `as const satisfies
 * Record<string, StringEntry>`, so each entry keeps its OWN literal
 * shape (some carry `pa`, most added since R5c don't — see that file's
 * own doc: "pa for onboarding + job flow at minimum"). Indexing a union
 * of differently-shaped object literals with a `Language` that isn't a
 * key on every member is a real type error, not a false positive — the
 * cast says what's already true at runtime, that `pa`/`hi` are always
 * optional on every entry.
 */
export function translate(key: StringKey, lang: Language): string {
  const entry = STRINGS[key] as { en: string; hi?: string; pa?: string };
  return entry[lang] ?? entry.en;
}

interface I18nValue {
  language: Language;
  /** `false` until the persisted preference (or its absence) has been read once. */
  ready: boolean;
  setLanguage: (lang: Language) => void;
  t: (key: StringKey) => string;
}

const I18nCtx = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(DEFAULT_LANGUAGE);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (cancelled) return;
        if (isLanguage(stored)) setLanguageState(stored);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    void AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => undefined);
  }, []);

  const t = useCallback((key: StringKey) => translate(key, language), [language]);

  const value = useMemo<I18nValue>(
    () => ({ language, ready, setLanguage, t }),
    [language, ready, setLanguage, t],
  );

  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}

export function useT(): I18nValue {
  const value = useContext(I18nCtx);
  if (!value) throw new Error("useT outside I18nProvider");
  return value;
}

/** Whether the rider has ever confirmed a language choice — gates the `/language` onboarding step, distinct from `ready` above (which is about the persisted VALUE, not whether a person has seen the screen). */
const CONFIRMED_KEY = "hkr_language_confirmed_v1";

export async function hasConfirmedLanguage(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(CONFIRMED_KEY)) === "1";
  } catch {
    return false;
  }
}

export async function setLanguageConfirmed(): Promise<void> {
  try {
    await AsyncStorage.setItem(CONFIRMED_KEY, "1");
  } catch {
    // A local UI preference. Losing it means the language screen shows
    // once more than strictly needed — not worth surfacing as an error.
  }
}
