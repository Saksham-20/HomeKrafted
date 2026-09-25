/**
 * The two React Native networking globals the rider app's upload modules
 * use, re-implemented over Node's `fetch` so the REAL `api/documents.ts` and
 * `api/jobPhotos.ts` can be driven from a Node process.
 *
 * **Why these two, and only these.** Everything else in `src/api/` is plain
 * `fetch`, which Node has. The upload modules use `XMLHttpRequest` (for
 * progress) and `FormData` with React Native's own convention of appending a
 * plain `{ uri, name, type }` object as the "file" — the native networking
 * layer reads that triple and streams the file at `uri`. Node's `FormData`
 * would stringify the object to `"[object Object]"`, so a bare pass-through
 * would upload nothing and look like a server fault.
 *
 * **What the shim refuses, on purpose.** The app comment on the Android
 * `content://` trap is that a part missing its `type` or `name` "uploads
 * nothing on a real device while succeeding locally". The shim therefore
 * throws when a file part is not the complete triple, so the failure is
 * loud here instead of silent on a phone. The bytes sent are the real file's
 * bytes, in a real multipart body, to the real server.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

interface RnFilePart {
  uri: string;
  name: string;
  type: string;
}

function isRnFilePart(value: unknown): value is RnFilePart {
  const v = value as Partial<RnFilePart> | null;
  return (
    !!v &&
    typeof v === "object" &&
    typeof v.uri === "string" &&
    v.uri !== "" &&
    typeof v.name === "string" &&
    v.name !== "" &&
    typeof v.type === "string" &&
    v.type !== ""
  );
}

class RnFormData {
  readonly parts: [string, unknown][] = [];
  append(name: string, value: unknown): void {
    this.parts.push([name, value]);
  }
}

type Handler = (() => void) | null;

class FakeXhr {
  status = 0;
  responseText = "";
  onload: Handler = null;
  onerror: Handler = null;
  onabort: Handler = null;
  upload: { onprogress: ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
    onprogress: null,
  };
  /** What went wrong when `onerror` fired, for a test to read. Never set by a real XHR. */
  lastError: unknown;

  private method = "GET";
  private url = "";
  private readonly headers: Record<string, string> = {};
  private readonly controller = new AbortController();

  static RealFormData: typeof FormData;

  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }

  abort(): void {
    this.controller.abort();
    this.onabort?.();
  }

  send(body: unknown): void {
    void this.run(body);
  }

  private async run(body: unknown): Promise<void> {
    try {
      if (!(body instanceof RnFormData)) throw new Error("the app sent something other than the FormData it built");
      const form = new FakeXhr.RealFormData();
      let bytesSent = 0;
      for (const [name, value] of body.parts) {
        if (typeof value === "string") {
          form.append(name, value);
          continue;
        }
        if (!isRnFilePart(value)) {
          throw new Error(
            `multipart part "${name}" is not a { uri, name, type } triple (${JSON.stringify(value)}). ` +
              "On a device this uploads nothing.",
          );
        }
        const path = value.uri.startsWith("file://") ? fileURLToPath(value.uri) : value.uri;
        const bytes = await readFile(path);
        bytesSent += bytes.length;
        form.append(name, new Blob([bytes], { type: value.type }), value.name);
      }
      const res = await fetch(this.url, { method: this.method, headers: this.headers, body: form, signal: this.controller.signal });
      this.status = res.status;
      this.responseText = await res.text();
      this.upload.onprogress?.({ lengthComputable: true, loaded: bytesSent, total: bytesSent });
      this.onload?.();
    } catch (error) {
      if ((error as { name?: string }).name === "AbortError") return;
      this.lastError = error;
      (globalThis as unknown as Record<string, unknown>).__hkLastXhrError = error;
      this.onerror?.();
    }
  }
}

/** Idempotent. Call before importing anything that constructs a `FormData`. */
export function installRnShims(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  if (g.__hkRnShims) return;
  FakeXhr.RealFormData = globalThis.FormData;
  g.FormData = RnFormData;
  g.XMLHttpRequest = FakeXhr;
  g.__hkRnShims = true;
}

/** The last XHR failure the shim swallowed into `onerror`, so a "couldn't send that photo" can be explained in the test output. */
export function lastXhrError(): unknown {
  return (globalThis as unknown as { __hkLastXhrError?: unknown }).__hkLastXhrError;
}
