import { EMERGENCY_NUMBER, triggerSos } from "@/sos/triggerSos";
import type { SosResponse } from "@/api/types";

const BODY = { lat: 30.74, lng: 76.79, jobId: "job1" };

describe("triggerSos", () => {
  test("on success, dial is never called", async () => {
    const response: SosResponse = {
      id: "sos1",
      status: "open",
      createdAt: "2026-09-25T09:00:00.000Z",
      emergencyContactPhone: "112",
      supportPhone: null,
      duplicate: false,
    };
    const send = jest.fn(async () => response);
    const dial = jest.fn();

    const outcome = await triggerSos(BODY, { send, dial });

    expect(outcome).toEqual({ sent: true, response });
    expect(send).toHaveBeenCalledWith(BODY);
    expect(dial).not.toHaveBeenCalled();
  });

  test("when the server call throws, it still dials 112 — never blocks an emergency on our own server", async () => {
    const send = jest.fn(async () => {
      throw new Error("Network request failed");
    });
    const dial = jest.fn();

    const outcome = await triggerSos(BODY, { send, dial });

    expect(dial).toHaveBeenCalledTimes(1);
    expect(dial).toHaveBeenCalledWith(EMERGENCY_NUMBER);
    expect(outcome).toMatchObject({ sent: false, dialed: true });
  });

  test("dial is awaited before the outcome resolves, even if it returns a promise", async () => {
    let dialResolved = false;
    const send = jest.fn(async () => {
      throw new Error("offline");
    });
    const dial = jest.fn(async () => {
      await Promise.resolve();
      dialResolved = true;
    });

    await triggerSos(BODY, { send, dial });

    expect(dialResolved).toBe(true);
  });

  test("a non-Error rejection still produces a readable fallback message", async () => {
    const send = jest.fn(async () => {
      throw "boom";
    });
    const dial = jest.fn();

    const outcome = await triggerSos(BODY, { send, dial });

    expect(outcome.sent).toBe(false);
    if (!outcome.sent) expect(typeof outcome.error).toBe("string");
  });
});
