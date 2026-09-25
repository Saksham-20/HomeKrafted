/**
 * The operator's side of the story, over plain HTTP — and the accounts the
 * client's own modules sign in as.
 *
 * Two different jobs, kept apart on purpose:
 *
 * - `AdminApi` is **raw `fetch`**, never the client's `lib/api`. It is how the
 *   run reads the server *independently* of the code under test (the response
 *   headers of a document stream, the exact body of a refusal, an audit row's
 *   trace) and how it creates the few things no client function creates
 *   (a fixture rider's KYC upload). Its requests are not recorded, so they
 *   never count as the client calling a route.
 * - `createAdminAccount` makes a real signed-in admin: registered through the
 *   public route, promoted in the database (the one thing no route does), then
 *   signed in again so the token carries the new role — role is a JWT claim.
 *   The returned `session` is what the run hands to the client's real
 *   `session.ts`, which is what every `lib/api` call then sends.
 */
import type { StoredSession } from "@/lib/auth/session";

import type { Db, Scratch } from "./db";
import { rawFetch } from "./http-log";

export interface HttpResult<T = unknown> {
  status: number;
  body: T;
  text: string;
  headers: Headers;
}

export class AdminApi {
  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
  ) {}

  async request<T = unknown>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<HttpResult<T>> {
    const res = await rawFetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let parsed: unknown = undefined;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }
    return { status: res.status, body: parsed as T, text, headers: res.headers };
  }

  /** As `request`, but any status outside 2xx throws with the server's own body — a failed fixture step must stop the story where it happened. */
  async ok<T = unknown>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const res = await this.request<T>(method, path, body, headers);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`${method} ${path} -> ${res.status} ${res.text.slice(0, 400)}`);
    }
    return res.body;
  }

  /** The raw bytes and headers of a GET, for a response that is not JSON. */
  async bytes(path: string): Promise<{ status: number; headers: Headers; body: Buffer }> {
    const res = await rawFetch(`${this.baseUrl}${path}`, { headers: { Authorization: `Bearer ${this.token}` } });
    return { status: res.status, headers: res.headers, body: Buffer.from(await res.arrayBuffer()) };
  }
}

export async function postJson(baseUrl: string, path: string, body: unknown, token?: string): Promise<HttpResult<Record<string, unknown>>> {
  const res = await rawFetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : {}, text, headers: res.headers };
}

export interface AdminAccount {
  userId: string;
  email: string;
  /** Raw HTTP as this admin. */
  api: AdminApi;
  /** What the client's own session shim holds while it acts as this admin. */
  session: StoredSession;
}

let seq = 0;

/**
 * A fresh admin holding exactly `scopes`. Registration is by email and
 * password, so no phone number is consumed and no OTP bypass is needed.
 */
export async function createAdminAccount(db: Db, scratch: Scratch, baseUrl: string, label: string, scopes: string[]): Promise<AdminAccount> {
  const email = `contract-${label}-${Date.now().toString(36)}${(seq += 1)}@example.test`;
  const password = "contract-password-123";
  const registered = await postJson(baseUrl, "/auth/register", { name: `Contract ${label}`, email, password });
  if (registered.status !== 201) throw new Error(`could not register the ${label} admin: ${registered.status} ${registered.text.slice(0, 300)}`);
  const userId = (registered.body.user as { id: string }).id;
  scratch.track("User", userId);

  await db.user.update({ where: { id: userId }, data: { role: "admin", adminScopes: scopes } });

  const signedIn = await postJson(baseUrl, "/auth/login", { email, password });
  if (signedIn.status !== 200) throw new Error(`could not sign the ${label} admin in: ${signedIn.status} ${signedIn.text.slice(0, 300)}`);
  const session = signedIn.body as unknown as StoredSession;
  return { userId, email, api: new AdminApi(baseUrl, session.accessToken), session };
}
