/**
 * The platform seams the story leans on, checked on their own.
 *
 * What the main story cannot show, because it only ever talks to a healthy
 * server:
 *
 * 1. **A failed connection is never a sign-out** (CLAUDE.md, 2026-09-06). With
 *    nothing listening, Node's `fetch` rejects with a `TypeError`; the app must
 *    turn that into its own status-0 `ApiError`, name the right party, and keep
 *    the stored session. (The story covers the other half of the rule: a 401
 *    whose refresh the server REJECTS does end the session.)
 * 2. **The React Native upload shim does what it claims.** A file part missing
 *    its `type` uploads nothing on Android while succeeding anywhere else, so
 *    the shim must refuse it loudly; and a complete `{ uri, name, type }` must
 *    arrive as a real multipart file with the real bytes. Otherwise every upload
 *    step in the story proves less than it appears to.
 *
 * Neither needs the real server: the first uses a port with nothing on it, the
 * second a throwaway local listener that records what it was sent.
 */
import http from "node:http";
import net from "node:net";

import { jpegAsset, removeScratchImages } from "./support/images";
import { lastXhrError } from "./support/rn-shims";

const user = { id: "u1", name: "A Rider", phone: "9845000000", role: "rider" as const, createdAt: "2026-09-25T00:00:00.000Z" };

afterAll(() => removeScratchImages());

/** A port that is free right now: bind one, read its number, release it. */
async function closedPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

interface AppModules {
  getMe: () => Promise<unknown>;
  uploadDocument: typeof import("@/api/documents").uploadDocument;
  ApiError: typeof import("@/api/http").ApiError;
  session: typeof import("@/platform/session");
  netinfo: { fetch: jest.Mock };
}

/**
 * Loads the app's modules in a FRESH registry with `EXPO_PUBLIC_API_URL` pointing where the test says —
 * `platform/env.ts` reads it at import — so this file never depends on, or can reach, anything else.
 */
/* `require`, not `import`: `jest.isolateModules` only isolates modules loaded inside its callback. */
/* eslint-disable @typescript-eslint/no-require-imports */
async function withApiAt<T>(apiUrl: string, run: (m: AppModules) => Promise<T>): Promise<T> {
  const saved = process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL = apiUrl;
  let modules!: AppModules;
  jest.isolateModules(() => {
    modules = {
      getMe: require("@/api/rider").getMe,
      uploadDocument: require("@/api/documents").uploadDocument,
      ApiError: require("@/api/http").ApiError,
      session: require("@/platform/session"),
      netinfo: require("@react-native-community/netinfo").default,
    };
  });
  try {
    return await run(modules);
  } finally {
    process.env.EXPO_PUBLIC_API_URL = saved;
  }
}
/* eslint-enable @typescript-eslint/no-require-imports */

const caught = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => null, (e: unknown) => e);

describe("the app's network failure handling, against a port with nothing listening", () => {
  test("an unreachable server is reported as the server's problem (status 0, SERVER_UNREACHABLE) and the session survives", async () => {
    const port = await closedPort();
    await withApiAt(`http://127.0.0.1:${port}/api/v1`, async ({ getMe, ApiError, session }) => {
      session.setSession({ accessToken: "a.b.c", refreshToken: "d.e.f", user });
      const error = (await caught(getMe())) as { status: number; code: string; message: string };
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(0);
      expect(error.code).toBe("SERVER_UNREACHABLE");
      expect(error.message).toMatch(/on our end/i);
      // A dropped connection proves nothing about the credential.
      expect(session.getSession()?.accessToken).toBe("a.b.c");
      expect(session.getRefreshToken()).toBe("d.e.f");
    });
  });

  test("a device with no network is told to check its connection (NETWORK_ERROR), and the session still survives", async () => {
    const port = await closedPort();
    await withApiAt(`http://127.0.0.1:${port}/api/v1`, async ({ getMe, ApiError, session, netinfo }) => {
      netinfo.fetch.mockResolvedValueOnce({ isConnected: false, isInternetReachable: false });
      session.setSession({ accessToken: "a.b.c", refreshToken: "d.e.f", user });
      const error = (await caught(getMe())) as { status: number; code: string; message: string };
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(0);
      expect(error.code).toBe("NETWORK_ERROR");
      expect(error.message).toMatch(/offline/i);
      expect(session.getSession()).not.toBeNull();
    });
  });
});

describe("the React Native upload shim", () => {
  test("a file part with no `type` (the Android content:// trap) is refused, and the app reports the upload as failed rather than sent", async () => {
    const port = await closedPort();
    await withApiAt(`http://127.0.0.1:${port}/api/v1`, async ({ uploadDocument, ApiError }) => {
      const asset = await jpegAsset("no-type", "#123456");
      const error = (await caught(uploadDocument("selfie", { ...asset, type: "" }))) as { code: string };
      expect(error).toBeInstanceOf(ApiError);
      expect(error.code).toBe("NETWORK_ERROR");
      expect(String(lastXhrError())).toMatch(/not a \{ uri, name, type \} triple/);
    });
  });

  test("a complete { uri, name, type } arrives as a real multipart file: the right route, the bearer token, the file's name and type, and the file's own bytes", async () => {
    let seen: { method?: string; url?: string; headers: http.IncomingHttpHeaders; body: Buffer } | null = null;
    const listener = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        seen = { method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) };
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ kind: "selfie", status: "pending", uploadedAt: "2026-09-25T00:00:00.000Z" }));
      });
    });
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const { port } = listener.address() as net.AddressInfo;
    try {
      await withApiAt(`http://127.0.0.1:${port}/api/v1`, async ({ uploadDocument, session }) => {
        session.setSession({ accessToken: "a.b.c", refreshToken: "d.e.f", user });
        const asset = await jpegAsset("complete", "#123456");
        const progress: number[] = [];
        const result = await uploadDocument("selfie", asset, { onProgress: (p) => progress.push(p) });
        expect(result).toEqual({ kind: "selfie", status: "pending", uploadedAt: "2026-09-25T00:00:00.000Z" });
        expect(progress.at(-1)).toBe(100);
      });
    } finally {
      await new Promise((resolve) => listener.close(resolve));
    }

    expect(seen).not.toBeNull();
    const request = seen as unknown as { method: string; url: string; headers: http.IncomingHttpHeaders; body: Buffer };
    expect(request.method).toBe("POST");
    expect(request.url).toBe("/api/v1/rider/documents/selfie");
    expect(request.headers.authorization).toBe("Bearer a.b.c");
    expect(String(request.headers["content-type"])).toMatch(/^multipart\/form-data; boundary=/);
    const text = request.body.toString("latin1");
    expect(text).toContain('name="file"');
    expect(text).toContain('filename="complete.jpg"');
    expect(text).toContain("Content-Type: image/jpeg");
    // A JPEG starts with FF D8 FF: the bytes on the wire are the file's, not a stringified object.
    expect(request.body.includes(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);
    expect(text).not.toContain("[object Object]");
  });
});
