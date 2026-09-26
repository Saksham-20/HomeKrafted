// `TaskManager.defineTask` must run before anything could ever call
// `startLocationUpdatesAsync` — including a headless relaunch on Android
// to deliver a background fix nobody "opened the app" for this session.
// This import is FIRST, ahead of every other import in the file, for
// exactly that reason (`src/location/task.ts`'s own doc comment).
import "@/location/task";

import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { Stack, router, usePathname } from "expo-router";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { FONT_MAP } from "@/theme/fonts";
import { colors } from "@/theme";
import { AuthProvider } from "@/auth/AuthContext";
import { I18nProvider } from "@/i18n";
import { hydrateSession, setPersistErrorHandler } from "@/platform/session";
import { registerNavigator } from "@/platform/navigation";
import { reportError } from "@/platform/reporter";
import { installNotificationHandler } from "@/push/foreground";

/**
 * One client for the whole app (offers polling, active-job/zone reads in
 * `(app)`) — module scope, not per-render, or every remount of a screen
 * that reads `useQuery` would drop its cache. `AuthProvider`'s own signed-
 * out state naturally stops every query from firing (each hook that uses
 * one is only ever mounted inside `(app)`, which the root gate never
 * reaches while signed out), so there's no need to clear this on sign-out.
 */
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
});

/**
 * The root layout. Adapted from `mobile/app/_layout.tsx` — same two boot
 * rules, minus the shopper providers (cart, wishlist, location) this app
 * has no use for.
 *
 * **The router is registered before anything can redirect.** `api/http.ts`
 * sends a dead refresh token to `/login`, and it cannot import
 * `expo-router` itself (every `src/api/*` module would then need a
 * navigation container to be tested under jest). `platform/navigation.ts`
 * holds the indirection; this is where the real navigator is handed to it.
 *
 * **Nothing renders until the fonts are registered.** React Native has no
 * font stack and no FOUT: a screen that renders before `useFonts`
 * resolves draws in the system face and then jumps to Fraunces, and the
 * type scale names families like `Fraunces_700Bold` that do not exist
 * until this resolves.
 *
 * **The native splash stays up until both fonts and the keychain are
 * ready.** `preventAutoHideAsync` at module scope, `hideAsync` inside an
 * effect after `ready` flips so it runs after the first real paint rather
 * than racing it.
 */
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * R6a: what the system does with a push that arrives while the app is open — an offer shows
 * and plays nothing (the offer modal already rings), a job push shows a banner. Module scope,
 * like the splash call above, so it is in place before any notification can arrive; the rule is
 * `src/push/handlers.ts`.
 */
installNotificationHandler();

export default function RootLayout() {
  const pathname = usePathname();
  const [hydrated, setHydrated] = useState(false);
  const [fontsLoaded, fontError] = useFonts(FONT_MAP);

  useEffect(() => {
    registerNavigator((path) => router.replace(path as never), () => pathname);
  }, [pathname]);

  useEffect(() => {
    setPersistErrorHandler((err) => reportError(err, { where: "session.persist" }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void hydrateSession().finally(() => {
      if (!cancelled) setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    // A missing font is not worth a blank app, but is worth knowing about.
    if (fontError) reportError(fontError, { where: "boot.fonts" });
  }, [fontError]);

  const ready = hydrated && (fontsLoaded || Boolean(fontError));

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <I18nProvider>
          <AuthProvider>
            {/*
              `edges={["top"]}` only — screens with a docked footer
              (`components/Screen`) own their own bottom inset, and adding
              it here too would double-pad every one of them.
            */}
            <SafeAreaView edges={["top"]} style={styles.safe}>
              <Stack screenOptions={{ headerShown: false }} />
            </SafeAreaView>
          </AuthProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
});
