/**
 * The app's "You looked at these" store (2026-12-13): the web's list
 * (`@shared/recently-viewed`) kept in AsyncStorage — product ids only, on
 * this phone, never sent anywhere.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RECENTLY_VIEWED_KEY, parseRecentlyViewed, rememberViewed } from "@shared/recently-viewed";
import { reportError } from "@/platform/reporter";

export async function rememberViewedProduct(id: string): Promise<void> {
  try {
    const list = parseRecentlyViewed(await AsyncStorage.getItem(RECENTLY_VIEWED_KEY));
    await AsyncStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(rememberViewed(list, id)));
  } catch (cause) {
    // A shortcut lost, not a purchase: worth a report, never a message.
    reportError(cause, { where: "recentlyViewed.remember" });
  }
}

/** The ids, newest first, re-read whenever the screen comes back into view; `clear` forgets them. */
export function useRecentlyViewed(): { ids: string[]; clear: () => void } {
  const [ids, setIds] = useState<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      AsyncStorage.getItem(RECENTLY_VIEWED_KEY)
        .then((raw) => live && setIds(parseRecentlyViewed(raw)))
        .catch((cause: unknown) => reportError(cause, { where: "recentlyViewed.read" }));
      return () => {
        live = false;
      };
    }, []),
  );

  const clear = useCallback(() => {
    setIds([]);
    void AsyncStorage.removeItem(RECENTLY_VIEWED_KEY).catch((cause: unknown) =>
      reportError(cause, { where: "recentlyViewed.clear" }),
    );
  }, []);

  return { ids, clear };
}
