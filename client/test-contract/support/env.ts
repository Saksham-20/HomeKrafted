/**
 * Where the contract run points, read once from the environment.
 *
 * `scripts/contract-admin.mjs` sets both when it boots its own server against
 * a scratch database; to point at a server somebody else is running, set them
 * by hand (`test-contract/README.md`). A missing one stops the run with the
 * sentence that says what to set, rather than defaulting to something that
 * might be a real environment.
 */

function required(name: string, value: string | undefined, hint: string): string {
  if (!value || value.trim() === "") {
    throw new Error(
      `${name} is not set. ${hint}\n` +
        `Run this through \`npm run contract:admin\` (it boots a scratch server and sets everything), ` +
        `or see client/test-contract/README.md to point it at a server you are already running.`,
    );
  }
  return value.trim();
}

export interface ContractConfig {
  /** `http://host:port/api/v1` — exactly what `NEXT_PUBLIC_API_URL` holds in a build. */
  apiUrl: string;
  /** `http://host:port`, for the two probes served outside `/api/v1`. */
  origin: string;
  /** A database the harness may seed and clean up. Never a production one. */
  databaseUrl: string;
}

export function contractConfig(): ContractConfig {
  const apiUrl = required("CONTRACT_API_URL", process.env.CONTRACT_API_URL, "It is the API base URL, e.g. http://127.0.0.1:4000/api/v1.").replace(/\/$/, "");
  const origin = /^(https?:\/\/[^/]+)/.exec(apiUrl)?.[1];
  if (!origin) throw new Error(`CONTRACT_API_URL (${apiUrl}) is not an http(s) URL.`);

  const databaseUrl = required(
    "CONTRACT_DATABASE_URL",
    process.env.CONTRACT_DATABASE_URL,
    "It is the connection string of the database the API under test uses; the run seeds riders, a kitchen, orders, deposits and deliveries into it and removes them again.",
  );

  return { apiUrl, origin, databaseUrl };
}
