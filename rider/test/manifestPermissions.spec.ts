/**
 * Which permissions `app.json` blocks, and why the two that the Play review (docs/RIDER-PLAY-LISTING.md
 * §5.2) singled out are treated differently.
 *
 *  - **`SYSTEM_ALERT_WINDOW` is blocked.** Expo's prebuild template puts it in the main manifest; the
 *    app draws no overlay (only React Native's dev tools do, and they declare it themselves in
 *    `src/debug`). Running `expo prebuild -p android` on a copy of this package, with and without the
 *    entry, changed exactly one line of the whole generated `android/` tree: the main manifest's
 *    `<uses-permission … SYSTEM_ALERT_WINDOW/>` became `… tools:node="remove"/>`.
 *  - **`WRITE_EXTERNAL_STORAGE` is NOT blocked, although the review suggested it could be.**
 *    `expo-image-picker`'s `launchCameraAsync` — every document and proof photo in this app — asks for
 *    it at runtime on Android 9 and below (`ensureCameraPermissionsAreGranted` in
 *    `ImagePickerModule.kt`) and refuses the whole capture without it. The app installs from Android 7
 *    (API 24). Blocking it turns every photo on an older phone into an error. The declaration is
 *    already capped at `maxSdkVersion 32`, so it is absent on Android 13 and later.
 *
 * The evidence lives in `node_modules`, so this fails when an upgrade changes it — which is when the
 * decision should be looked at again, not silently kept.
 */
import fs from "fs";
import path from "path";

const ROOT = path.resolve(__dirname, "..");
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, "app.json"), "utf8")).expo as {
  android: { permissions: string[]; blockedPermissions: string[] };
};

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("blockedPermissions", () => {
  test("blocks the three the camera-only design never needs, and the overlay permission the template adds", () => {
    expect(appJson.android.blockedPermissions).toEqual(["READ_MEDIA_IMAGES", "READ_EXTERNAL_STORAGE", "RECORD_AUDIO", "SYSTEM_ALERT_WINDOW"]);
  });

  test("nothing is both requested and blocked", () => {
    const requested = new Set(appJson.android.permissions);

    expect(appJson.android.blockedPermissions.filter((name) => requested.has(name))).toEqual([]);
  });

  test("the app draws no overlay: no source file of its own touches the overlay APIs or names the permission", () => {
    const offenders = ["src", "app"]
      .flatMap((dir) => sourceFiles(path.join(ROOT, dir)))
      .filter((file) => /canDrawOverlays|TYPE_APPLICATION_OVERLAY|ACTION_MANAGE_OVERLAY_PERMISSION|SYSTEM_ALERT_WINDOW/.test(fs.readFileSync(file, "utf8")))
      .map((file) => path.relative(ROOT, file));

    expect(offenders).toEqual([]);
  });
});

describe("WRITE_EXTERNAL_STORAGE stays, because the camera needs it on old Android", () => {
  const picker = path.join(ROOT, "node_modules", "expo-image-picker", "android", "src", "main", "java", "expo", "modules", "imagepicker", "ImagePickerModule.kt");

  test("is not blocked and not requested by the app itself (the picker's own manifest carries it, capped at API 32)", () => {
    expect(appJson.android.blockedPermissions).not.toContain("WRITE_EXTERNAL_STORAGE");
    expect(appJson.android.permissions).not.toContain("WRITE_EXTERNAL_STORAGE");
  });

  test("expo-image-picker still asks for it before the camera on Android below 10 — if this fails, re-decide whether it may be blocked", () => {
    const source = fs.readFileSync(picker, "utf8");

    expect(source).toMatch(/Manifest\.permission\.WRITE_EXTERNAL_STORAGE\.takeIf \{ Build\.VERSION\.SDK_INT < Build\.VERSION_CODES\.Q \}/);
    // ...and refuses the capture without it (the branch below API 29 requires both to be granted).
    expect(source).toMatch(/permissionsResponse\[Manifest\.permission\.WRITE_EXTERNAL_STORAGE\]\?\.status == PermissionsStatus\.GRANTED/);
  });

  test("the camera is how every photo here is taken: `launchCameraAsync` in both photo components", () => {
    for (const file of ["src/components/PhotoTile.tsx", "src/components/ProofPhotoButton.tsx"]) {
      expect(fs.readFileSync(path.join(ROOT, file), "utf8")).toContain("launchCameraAsync");
    }
  });

  test("React Native's own minSdk is below 29, so the app does run where the picker needs it", () => {
    const catalog = fs.readFileSync(path.join(ROOT, "node_modules", "react-native", "gradle", "libs.versions.toml"), "utf8");
    const minSdk = Number(/^minSdk = "(\d+)"/m.exec(catalog)?.[1]);

    expect(minSdk).toBeGreaterThan(0);
    expect(minSdk).toBeLessThan(29);
  });
});
