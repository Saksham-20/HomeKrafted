// Runs before every contract test file, before any client module is imported.
//
// Three things the client reads at import time or on first use:
//
//  - `NEXT_PUBLIC_API_URL` — where `lib/api/http.ts` sends requests. With no
//    URL the client would fall back to `http://localhost:4000/api/v1`, and a
//    developer running the real server there would be tested against by
//    accident. A run that was not given a server is pointed at a discard port
//    instead, and `support/env.ts` refuses to start the story without a real
//    one.
//  - `NEXT_PUBLIC_USE_MOCK` — forced off. Every admin module answers empty or
//    throws 501 in mock mode, which would make the whole run pass or fail for
//    a reason that has nothing to do with the server.
//  - `window`, `navigator.locks`, `document.cookie` — see `support/browser.ts`.
//
// Nothing about the server, and nothing about the client's own modules, is
// stubbed.

import { installBrowser } from "./support/browser";
import { installRecorder } from "./support/http-log";

const apiUrl = process.env.CONTRACT_API_URL || "http://127.0.0.1:9/api/v1";
process.env.NEXT_PUBLIC_API_URL = apiUrl;
process.env.NEXT_PUBLIC_USE_MOCK = "false";

// Recorder first, browser second (the browser wraps the recorder's fetch).
installRecorder();
installBrowser(new URL(apiUrl).origin);
