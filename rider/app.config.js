/**
 * The dynamic half of the app config (R6a). `app.json` stays the authority for everything that
 * does not depend on the machine building the app — Expo passes it in as `config`, and this
 * returns it untouched apart from one thing: **`android.googleServicesFile`, and only when
 * `GOOGLE_SERVICES_JSON` is set.**
 *
 * `google-services.json` is Firebase's client config for this app (the project the FCM key
 * belongs to). Push needs it in the build: without it Firebase is not initialised, the app has
 * no device token to register (`src/push/register.ts` treats that as "push unavailable" and
 * polling carries on), and everything else works. It is supplied per build, never committed
 * (`.gitignore`) and never hardcoded here — a `./google-services.json` written into `app.json`
 * makes `expo prebuild` fail for anybody who does not have the file, which is everyone until the
 * owner has made a Firebase project.
 *
 *  - **EAS:** create a *file* secret named `GOOGLE_SERVICES_JSON` (`eas env:create`, type
 *    `file`); EAS sets the variable to the path of the uploaded file on the build machine.
 *  - **Local:** `GOOGLE_SERVICES_JSON=./google-services.json npx expo prebuild …`.
 *
 * `README.md`, "Push", says the same in the order somebody would do it.
 */
module.exports = ({ config }) => {
  const googleServicesFile = (process.env.GOOGLE_SERVICES_JSON ?? "").trim();
  if (!googleServicesFile) return { ...config };
  return { ...config, android: { ...config.android, googleServicesFile } };
};
