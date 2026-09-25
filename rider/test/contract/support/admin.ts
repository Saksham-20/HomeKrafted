/**
 * The operator's side of the story, over plain HTTP.
 *
 * The rider app never calls these routes, so they do not go through the
 * app's `http.ts`; they are how the run plays the admin (approving a
 * rider, dispatching a job, verifying a deposit) the way the panel would.
 * The admin is a real signed-in account: registered through the public
 * route, promoted in the database (the one thing no route does), then
 * signed in again so the token carries the new role — role is a JWT claim.
 */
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
    private token: string,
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

  /** As `request`, but any status outside 2xx throws with the server's own body — a failed admin step must stop the story where it happened. */
  async ok<T = unknown>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const res = await this.request<T>(method, path, body, headers);
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`admin ${method} ${path} -> ${res.status} ${res.text.slice(0, 400)}`);
    }
    return res.body;
  }
}

async function postJson(baseUrl: string, path: string, body: unknown): Promise<HttpResult<Record<string, any>>> {
  const res = await rawFetch(`${baseUrl}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : {}, text, headers: res.headers };
}

let seq = 0;

/**
 * A fresh admin holding exactly the sections the story uses (`riders` for the
 * queue and SOS, `orders` for manual despatch, `finance` for deposits, `support` for
 * the desk's reply to a ticket).
 * Registration is by email and password, so no phone number is consumed.
 */
export async function createAdmin(db: Db, scratch: Scratch, baseUrl: string): Promise<AdminApi> {
  const email = `contract-admin-${Date.now().toString(36)}${(seq += 1)}@example.test`;
  const password = "contract-password-123";
  const registered = await postJson(baseUrl, "/auth/register", { name: "Contract Admin", email, password });
  if (registered.status !== 201) throw new Error(`could not register the admin: ${registered.status} ${registered.text.slice(0, 300)}`);
  const userId = registered.body.user.id as string;
  scratch.track("User", userId);

  await db.user.update({ where: { id: userId }, data: { role: "admin", adminScopes: ["riders", "orders", "finance", "support"] } });

  const signedIn = await postJson(baseUrl, "/auth/login", { email, password });
  if (signedIn.status !== 200) throw new Error(`could not sign the admin in: ${signedIn.status} ${signedIn.text.slice(0, 300)}`);
  return new AdminApi(baseUrl, signedIn.body.accessToken as string);
}
