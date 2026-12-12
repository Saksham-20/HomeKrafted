import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { Stack, router, usePathname } from "expo-router";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { FONT_MAP } from "@/theme/fonts";
import { colors } from "@/theme";
import { AuthProvider, useAuth } from "@/auth/AuthContext";
import { QueryProvider } from "@/query/QueryProvider";
import { LocationProvider } from "@/location/LocationContext";
import { CartProvider } from "@/cart/CartContext";
import { WishlistProvider } from "@/wishlist/WishlistContext";
import { CartBar } from "@/cart/CartBar";
import { BackBar } from "@/components/BackBar";
import { SET_PASSWORD_PATH } from "@shared/auth/must-change-password";

import { hydrateSession, setPersistErrorHandler } from "@/platform/session";
import { registerNavigator } from "@/platform/navigation";
import { reportError } from "@/platform/reporter";
import { checkIndianGrouping } from "@/platform/intl";

/**
 * The root layout owns two pieces of boot order, and both matter.
 *
 * **The router is registered before anything can redirect.** `platform/
 * http.ts` sends a `403 PASSWORD_CHANGE_REQUIRED` to the set-password
 * screen and a dead refresh token to sign-in, and it cannot import
 * `expo-router` itself (~30 shared `lib/api` modules would then need a
 * navigation container to be tested). `platform/navigation.ts` holds the
 * indirection; this is where the real navigator is handed to it.
 *
 * **Nothing renders until the fonts are registered.** React Native has no
 * font stack and no FOUT to fall back through: a screen that renders
 * before `useFonts` resolves draws in the system face and then jumps to
 * Fraunces, which is a layout shift on the first thing anybody sees. The
 * type scale also names families like `Fraunces_700Bold` that simply do
 * not exist until this resolves.
 *
 * **The native splash stays up until both are done.** `app.json` has
 * configured a branded splash from the day the icons were generated and
 * nothing in JS ever held it: it auto-hid the moment the React view
 * mounted, and this component returns `null` until the fonts and the
 * keychain are ready — so the app opened on the brand mark, flashed a
 * bare canvas, and then drew the first screen. `preventAutoHideAsync` at
 * module scope is what closes that gap; the hide is in an effect so it
 * runs after the first real paint rather than racing it.
 *
 * **A failed keychain write is reported, not swallowed.** Losing a
 * persist means signing in again on the next launch, and on a HomeKrafter
 * holding an admin-issued temporary password that is a real cost.
 *
 * **The keychain is read before the first request.** Every session getter
 * is synchronous — that is the contract `http.ts` and the ported contexts
 * rely on — so the async `SecureStore` read happens once, here, and
 * nothing renders until it has. Rendering first would fire the first
 * authed request with no token and sign a returning user out on every
 * cold start.
 */
/*
  Module scope on purpose: this has to run before the first render, and an
  effect is already too late — by then the splash has gone. It rejects if
  the splash is already hidden, which is not worth crashing over.
*/
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const pathname = usePathname();
  const [hydrated, setHydrated] = useState(false);
  const [fontsLoaded, fontError] = useFonts(FONT_MAP);

  // Registered in an effect that runs before the first paint of any
  // screen. `usePathname` is read through a ref-free closure so the
  // registration itself never needs to be redone.
  useEffect(() => {
    registerNavigator((path) => router.replace(path as never), () => pathname);
  }, [pathname]);

  useEffect(() => {
    setPersistErrorHandler((err) => reportError(err, { where: "session.persist" }));

    // One measurement, once, on the engine feature every price depends on
    // (E8). Expected to pass; here because "expected" is not "measured",
    // and a wrong price column is otherwise invisible until somebody
    // screenshots one. See src/platform/intl.ts for the remedy.
    const intl = checkIndianGrouping();
    if (!intl.ok) {
      reportError(new Error(`Intl en-IN grouping is wrong: ${intl.got}`), {
        where: "boot.intl",
      });
    }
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
    // A missing font is not worth a blank app — the system face is ugly
    // here, not broken — but it is worth knowing about, because every
    // screen would silently render in the wrong type.
    if (fontError) reportError(fontError, { where: "boot.fonts" });
  }, [fontError]);

  const ready = hydrated && (fontsLoaded || Boolean(fontError));

  useEffect(() => {
    // After the first paint, not instead of it: hiding as soon as `ready`
    // flips would show one blank frame before the tree commits.
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    // Query outside Auth: the offline cache is restored from disk before
    // anything asks for data, and a sign-out clears session state without
    // tearing down a client mid-flight.
    <SafeAreaProvider>
      <QueryProvider>
      <AuthProvider>
        {/*
          Location wraps everything, the way the web's does — it is read
          by six browse surfaces and by checkout's delivery confirm, and a
          narrower mount means the next screen that needs it re-reads
          storage and disagrees with the header. It gates nothing: no
          coordinates is a supported state on every screen inside it.

          Inside Auth rather than outside, unlike the web, because the
          web's provider wraps `/admin/*` and `/seller/*` too and pays for
          it with a pathname check. There are no admin routes here, and
          kitchen mode has no location ask of its own.
        */}
        <LocationProvider>
          {/*
            Cart inside Auth, because it reads the signed-in user and
            re-reads when that changes — a signed-out visitor has no cart
            and every screen renders correctly against an empty one.
          */}
          <CartProvider>
            {/*
              Wishlist beside the cart and for the same reasons: it reads
              the signed-in user, re-reads when that changes, and a
              signed-out visitor has an empty one that every screen
              renders correctly against. The heart is on every product
              card, so a narrower mount would mean the next grid re-reads
              and disagrees with the one behind it.
            */}
            <WishlistProvider>
              <PasswordGate />
              {/*
                **The top inset, in one place (2026-09-06).**

                Both layouts run `headerShown: false`, and nothing applied
                a safe-area inset — so on a notched phone every screen
                drew its first line under the status bar. Measured on an
                iPhone 17 Pro simulator: the Home `h1` read "Homek⬛" with
                the rest behind the Dynamic Island, and the account
                screen's name did the same. It is systemic rather than
                per-screen, so it is fixed here rather than in 28 files.

                `edges={["top"]}` only: the tab bar already handles the
                bottom inset, and adding it here would push the docked
                `CartBar` up by the home-indicator height on every screen.
              */}
              <SafeAreaView edges={["top"]} style={styles.safe}>
                {/*
                  **The way back, in the same one place, and for the same
                  reason (2026-09-06).** `headerShown: false` also means no
                  back button: the sweep found 23 of the 24 pushed screens
                  offering no control to leave at all. See BackBar — it
                  renders nothing on a tab root.
                */}
                <BackBar />
                <Stack screenOptions={{ headerShown: false }} />
              </SafeAreaView>
              {/* Docked over the stack, hidden on /cart and /checkout. */}
              <CartBar />
            </WishlistProvider>
          </CartProvider>
        </LocationProvider>
        </AuthProvider>
      </QueryProvider>
    </SafeAreaProvider>
  );
}

/**
 * The second half of the forced password change.
 *
 * `platform/http.ts` already routes a 403 `PASSWORD_CHANGE_REQUIRED` to
 * the set-password screen, and that is the authority — the server decides,
 * every time. This reads the same fact off the stored session so the app
 * does not have to make a doomed request first and show its refusal on
 * the way there.
 *
 * `/forgot-password` is deliberately reachable while the flag is set. It
 * is the way out for a HomeKrafter who signed in with a one-time code and
 * has no old password to type, and gating it would rebuild the closed
 * loop the set-password screen exists to open.
 */
function PasswordGate() {
  const { mustChangePassword } = useAuth();
  const pathname = usePathname();

  useEffect(() => {
    if (!mustChangePassword) return;
    if (pathname.startsWith(SET_PASSWORD_PATH)) return;
    if (pathname.startsWith("/forgot-password")) return;
    router.replace(SET_PASSWORD_PATH as never);
  }, [mustChangePassword, pathname]);

  return null;
}

const styles = StyleSheet.create({
  // The inset view has to fill, or the stack under it collapses to the
  // height of its own content and the tab screens render in a strip.
  safe: { flex: 1, backgroundColor: colors.bg },
});
