/**
 * Where the contract run points, read once from the environment.
 *
 * `scripts/contract-run.mjs` sets all of these when it boots its own server
 * against a scratch database; to point at a server somebody else is running,
 * set them by hand (`rider/README.md`, "Contract test"). A missing one stops
 * the run with the sentence that says what to set, rather than defaulting to
 * something that might be a real environment.
 */

function required(name: string, value: string | undefined, hint: string): string {
  if (!value || value.trim() === "") {
    throw new Error(
      `${name} is not set. ${hint}\n` +
        `Run this through \`npm run contract\` (it boots a scratch server and sets everything), ` +
        `or see rider/README.md "Contract test" to point it at a server you are already running.`,
    );
  }
  return value.trim();
}

export interface ContractConfig {
  /** `http://host:port/api/v1` — exactly what `EXPO_PUBLIC_API_URL` holds in a build. */
  apiUrl: string;
  /** `http://host:port`, for the two probes served outside `/api/v1`. */
  origin: string;
  /** A database the harness may seed and clean up. Never a production one. */
  databaseUrl: string;
  /** The rider's phone as a rider types it: ten digits, no country code. */
  riderPhone: string;
  /** The scoped OTP test code the server was started with (`OTP_TEST_CODE`). */
  otpCode: string;
  /**
   * Whether the server runs with its real defaults for the two per-session
   * throttles (SOS: 5 a minute, data export: 3 an hour), so a sixth SOS press
   * and a fourth export must answer 429.
   */
  expectThrottles: boolean;
}

export function contractConfig(): ContractConfig {
  const apiUrl = required("CONTRACT_API_URL", process.env.CONTRACT_API_URL, "It is the API base URL, e.g. http://127.0.0.1:4000/api/v1.").replace(/\/$/, "");
  const origin = /^(https?:\/\/[^/]+)/.exec(apiUrl)?.[1];
  if (!origin) throw new Error(`CONTRACT_API_URL (${apiUrl}) is not an http(s) URL.`);

  const databaseUrl = required(
    "CONTRACT_DATABASE_URL",
    process.env.CONTRACT_DATABASE_URL,
    "It is the connection string of the database the API under test uses; the run seeds a kitchen and orders into it and removes them again.",
  );
  const riderPhone = required(
    "CONTRACT_RIDER_PHONE",
    process.env.CONTRACT_RIDER_PHONE,
    "It is a ten-digit number that is in the server's OTP_TEST_PHONES and has never signed up (the run creates it as a new rider).",
  ).replace(/\D/g, "");
  if (!/^[6-9]\d{9}$/.test(riderPhone)) {
    throw new Error(`CONTRACT_RIDER_PHONE must be a ten-digit Indian mobile number without the country code, got "${riderPhone}".`);
  }

  return {
    apiUrl,
    origin,
    databaseUrl,
    riderPhone,
    otpCode: (process.env.CONTRACT_OTP_CODE ?? "123456").trim(),
    expectThrottles: (process.env.CONTRACT_EXPECT_THROTTLES ?? "true").trim() !== "false",
  };
}
