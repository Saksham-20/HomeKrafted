/**
 * The build side of push (R6a): `app.config.js` and the `expo-notifications` plugin entry in
 * `app.json`, the underscore-named ring, and the fact that all three agree with
 * `src/push/channel.ts`.
 *
 * **The sound-name finding, pinned by running the plugin's own code.** The bundled ring is
 * `assets/audio/offer-ring.wav` (a hyphen). The `expo-notifications` config plugin copies each
 * `sounds` entry to `android/app/src/main/res/raw/<same name>` and refuses a name that is not a
 * valid Android resource name (`[a-z][a-z0-9_]*`) — so `sounds: ["…/offer-ring.wav"]` makes
 * `expo prebuild` throw `Resource name "offer-ring" is not valid`. Hence a second file,
 * `offer_ring.wav`, the same bytes, written by `scripts/generate-ring-tone.mjs`, and named by both
 * the plugin and the channel. Here that is not asserted from a comment: the plugin's real
 * `setNotificationSounds` is run over a scratch project root, once with each name.
 *
 * `app.config.js`: with `GOOGLE_SERVICES_JSON` set (an EAS file secret — the variable holds the
 * file's path) `android.googleServicesFile` is that path and nothing else changes; without it the
 * config is `app.json` as it stands, so `expo prebuild` works for anybody without the Firebase file.
 */
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

import { OFFER_CHANNEL_SOUND } from "@/push/channel";
import { colors } from "@/theme";

jest.mock("expo-notifications", () => jest.requireActual("./notificationsMock").makeNotificationsMock());

const ROOT = path.resolve(__dirname, "..");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const appConfig = require("../app.config.js") as (ctx: { config: Record<string, unknown> }) => Record<string, any>;
const staticConfig = require("../app.json").expo as Record<string, any>;
// The plugin's own code — what `expo prebuild` runs.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { setNotificationSounds } = require("expo-notifications/plugin/build/withNotificationsAndroid") as {
  setNotificationSounds: (projectRoot: string, sounds: string[]) => void;
};

const scratch: string[] = [];
function scratchRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hk-rider-config-"));
  scratch.push(dir);
  return dir;
}
afterAll(() => {
  for (const dir of scratch) fs.rmSync(dir, { recursive: true, force: true });
});

const savedEnv = process.env.GOOGLE_SERVICES_JSON;
afterEach(() => {
  if (savedEnv === undefined) delete process.env.GOOGLE_SERVICES_JSON;
  else process.env.GOOGLE_SERVICES_JSON = savedEnv;
});

describe("app.config.js", () => {
  test("without GOOGLE_SERVICES_JSON the config is app.json's, and has no googleServicesFile — prebuild works for everybody", () => {
    delete process.env.GOOGLE_SERVICES_JSON;
    const resolved = appConfig({ config: staticConfig });
    expect(resolved).toEqual(staticConfig);
    expect(resolved.android).not.toHaveProperty("googleServicesFile");
    expect(resolved.android.package).toBe("in.homekrafted.rider");
  });

  test("with it set, android.googleServicesFile is that path, and everything else is untouched", () => {
    process.env.GOOGLE_SERVICES_JSON = "/home/expo/workingdir/build/google-services.json";
    const resolved = appConfig({ config: staticConfig });
    expect(resolved.android.googleServicesFile).toBe("/home/expo/workingdir/build/google-services.json");
    expect(resolved).toEqual({
      ...staticConfig,
      android: { ...staticConfig.android, googleServicesFile: "/home/expo/workingdir/build/google-services.json" },
    });
    // The permissions, the package and the plugins survive the spread.
    expect(resolved.android.permissions).toEqual(staticConfig.android.permissions);
    expect(resolved.plugins).toEqual(staticConfig.plugins);
  });

  test.each(["", "   "])("a blank value (%j) is treated as unset, not as a path", (blank) => {
    process.env.GOOGLE_SERVICES_JSON = blank;
    expect(appConfig({ config: staticConfig }).android).not.toHaveProperty("googleServicesFile");
  });

  test("it does not mutate the config it is given", () => {
    process.env.GOOGLE_SERVICES_JSON = "/x/google-services.json";
    const before = JSON.stringify(staticConfig);
    appConfig({ config: staticConfig });
    expect(JSON.stringify(staticConfig)).toBe(before);
  });

  test("app.json itself never names a google-services.json (a hardcoded, absent file breaks prebuild for everyone)", () => {
    expect(JSON.stringify(staticConfig)).not.toContain("google-services");
  });

  test("the file is git-ignored: it is supplied per build, never committed", () => {
    expect(fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8").split("\n")).toContain("google-services.json");
  });
});

describe("the expo-notifications plugin entry in app.json", () => {
  const entry = (staticConfig.plugins as unknown[]).find((p) => Array.isArray(p) && p[0] === "expo-notifications") as [string, { sounds: string[]; color?: string }] | undefined;

  test("is configured (not the bare string), with the underscore-named ring", () => {
    expect(entry).toBeDefined();
    expect(entry![1].sounds).toEqual(["./assets/audio/offer_ring.wav"]);
  });

  test("its tint is the brand's pine (`colors.pine`, from tokens.generated.ts), not an invented colour — and there is no small-icon entry: no white-on-transparent brand mark exists yet", () => {
    expect(entry![1].color).toBe(colors.pine);
    expect(entry![1].color).toBe("#234233");
    expect(entry![1]).not.toHaveProperty("icon");
  });
});

describe("the sound name — the plugin's own code is the judge", () => {
  test("the hyphenated file makes the plugin refuse (this is why offer_ring.wav exists)", () => {
    expect(() => setNotificationSounds(scratchRoot(), ["./assets/audio/offer-ring.wav"])).toThrow(/Resource name "offer-ring" is not valid/);
  });

  test("the sounds app.json lists are copied by the plugin, and the channel's sound is one of the files it copied", () => {
    const sounds = (staticConfig.plugins as unknown[]).find((p) => Array.isArray(p) && p[0] === "expo-notifications") as [string, { sounds: string[] }];
    const project = scratchRoot();
    fs.mkdirSync(path.join(project, "assets", "audio"), { recursive: true });
    for (const sound of sounds[1].sounds) fs.copyFileSync(path.join(ROOT, sound), path.join(project, sound));

    expect(() => setNotificationSounds(project, sounds[1].sounds)).not.toThrow();

    const raw = fs.readdirSync(path.join(project, "android", "app", "src", "main", "res", "raw"));
    expect(raw).toEqual(["offer_ring.wav"]);
    // What the native side does with the channel's `sound`: strip the extension, look the name up in `raw`.
    expect(raw).toContain(OFFER_CHANNEL_SOUND);
    expect(path.parse(OFFER_CHANNEL_SOUND).name).toBe("offer_ring");
  });

  test("the two ring files are one sound, byte for byte", () => {
    const inApp = fs.readFileSync(path.join(ROOT, "assets", "audio", "offer-ring.wav"));
    const forChannel = fs.readFileSync(path.join(ROOT, "assets", "audio", "offer_ring.wav"));
    expect(forChannel.equals(inApp)).toBe(true);
    expect(inApp.subarray(0, 4).toString("ascii")).toBe("RIFF");
  });

  test("`npm run ring` is deterministic and writes both: run in a scratch copy, it reproduces the committed files exactly", () => {
    const project = scratchRoot();
    fs.mkdirSync(path.join(project, "scripts"), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "scripts", "generate-ring-tone.mjs"), path.join(project, "scripts", "generate-ring-tone.mjs"));
    execFileSync(process.execPath, [path.join(project, "scripts", "generate-ring-tone.mjs")], { stdio: "pipe" });

    for (const name of ["offer-ring.wav", "offer_ring.wav"]) {
      const generated = fs.readFileSync(path.join(project, "assets", "audio", name));
      const committed = fs.readFileSync(path.join(ROOT, "assets", "audio", name));
      expect(generated.equals(committed)).toBe(true);
    }
  });
});
