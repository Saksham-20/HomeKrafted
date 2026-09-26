/**
 * What the server sends is what the app understands (R6a). The three push builders live in
 * `server/src/rider/rider-push.ts` (pure: no Prisma, no clock, no network); the app's parser is
 * `src/push/handlers.ts`. Nothing else connects them — FCM carries strings between two packages that
 * are built and released separately — so a renamed `data` key on one side is a push that arrives,
 * rings, and does nothing.
 *
 * The server's file is transpiled here (the same TypeScript compiler `tsc` uses, no build needed) and
 * its real builders are called; whatever they emit is fed to the app's real parser. Nothing about the
 * payloads is retyped in this file except the ids the builders are handed.
 *
 * Like `client/lib/rider-legal`'s parity spec, it reads across the package boundary on purpose, and it
 * fails — loudly — if the server file is not where it should be, because a parity check that finds
 * nothing reports success.
 */
import fs from "fs";
import path from "path";
import ts from "typescript";

import { OFFER_CHANNEL_ID } from "@/push/channel";
import { parsePushData, tapHrefFor, effectsFor } from "@/push/handlers";

jest.mock("expo-notifications", () => jest.requireActual("./notificationsMock").makeNotificationsMock());

const SERVER_FILE = path.resolve(__dirname, "../../server/src/rider/rider-push.ts");

interface ServerPush {
  notification: { title: string; body: string };
  data: Record<string, unknown>;
  android: { priority: string; ttl: string; notification: { channel_id: string; tag: string } };
}

interface ServerBuilders {
  OFFERS_CHANNEL_ID: string;
  buildOfferPush: (input: { offerId: string; expiresAt: Date; now: Date }) => ServerPush;
  buildAssignedPush: (input: { jobId: string; jobNumber: string }) => ServerPush;
  buildCancelledPush: (input: { jobId: string; jobNumber: string }) => ServerPush;
}

function loadServerBuilders(): ServerBuilders {
  if (!fs.existsSync(SERVER_FILE)) {
    throw new Error(`The server's push builders are not at ${SERVER_FILE}. If the file moved, move this path with it — the parity check must not pass by finding nothing.`);
  }
  const { outputText } = ts.transpileModule(fs.readFileSync(SERVER_FILE, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const mod = { exports: {} as Record<string, unknown> };
  // The file has type-only imports, which the transpile erases; nothing is left to `require`.
  new Function("module", "exports", "require", outputText)(mod, mod.exports, () => {
    throw new Error("rider-push.ts is meant to be pure: it may import types only");
  });
  return mod.exports as unknown as ServerBuilders;
}

const server = loadServerBuilders();
const NOW = new Date("2026-09-26T09:00:00.000Z");
const OFFER_ID = "cm1offerid000000000000001";
const JOB_ID = "cm1jobid00000000000000001";

describe("what the server's builders emit, through the app's parser", () => {
  test("an offer: the app reads the offer id, refetches the offer and opens Home on a tap", () => {
    const push = server.buildOfferPush({ offerId: OFFER_ID, expiresAt: new Date("2026-09-26T09:00:45.000Z"), now: NOW });
    expect(parsePushData(push.data)).toEqual({ type: "offer", offerId: OFFER_ID });
    expect(effectsFor(parsePushData(push.data))).toEqual({ refetchOffer: true, refetchActiveJob: false });
    expect(tapHrefFor(parsePushData(push.data))).toBe("/(app)/(tabs)");
  });

  test("a job assigned: the app reads the job id and a tap opens that job", () => {
    const push = server.buildAssignedPush({ jobId: JOB_ID, jobNumber: "HKD-000123" });
    expect(parsePushData(push.data)).toEqual({ type: "job_assigned", jobId: JOB_ID });
    expect(tapHrefFor(parsePushData(push.data))).toBe(`/job/${JOB_ID}`);
  });

  test("a job cancelled: the app reads the job id and a tap opens Home", () => {
    const push = server.buildCancelledPush({ jobId: JOB_ID, jobNumber: "HKD-000123" });
    expect(parsePushData(push.data)).toEqual({ type: "job_cancelled", jobId: JOB_ID });
    expect(tapHrefFor(parsePushData(push.data))).toBe("/(app)/(tabs)");
  });

  test("every value the server puts in `data` is a string (FCM data carries nothing else)", () => {
    const all = [
      server.buildOfferPush({ offerId: OFFER_ID, expiresAt: new Date("2026-09-26T09:00:45.000Z"), now: NOW }),
      server.buildAssignedPush({ jobId: JOB_ID, jobNumber: "HKD-000123" }),
      server.buildCancelledPush({ jobId: JOB_ID, jobNumber: "HKD-000123" }),
    ];
    for (const push of all) {
      for (const [key, value] of Object.entries(push.data)) expect([key, typeof value]).toEqual([key, "string"]);
    }
  });
});

describe("the channel the server names is the channel the app creates", () => {
  test("`offers` on both sides (a push to an id the phone does not have is drawn on Android's default channel: a quiet offer)", () => {
    expect(server.OFFERS_CHANNEL_ID).toBe(OFFER_CHANNEL_ID);
    for (const push of [
      server.buildOfferPush({ offerId: OFFER_ID, expiresAt: new Date("2026-09-26T09:00:45.000Z"), now: NOW }),
      server.buildAssignedPush({ jobId: JOB_ID, jobNumber: "HKD-000123" }),
      server.buildCancelledPush({ jobId: JOB_ID, jobNumber: "HKD-000123" }),
    ]) {
      expect(push.android.notification.channel_id).toBe(OFFER_CHANNEL_ID);
    }
  });
});
