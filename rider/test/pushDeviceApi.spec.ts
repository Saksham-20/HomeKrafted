/**
 * `src/api/device.ts` — the two routes (R6a): `PUT /rider/me/device` and
 * `POST /rider/me/device/unregister`. What is pinned is the request: the verb, the path, the
 * body, that the token is only ever in the BODY (a URL is logged by every proxy on the way),
 * and that a refusal is thrown to the caller, not swallowed. Whether the server's answer has
 * the promised shape is the contract story's job (`test/contract`), against the real server.
 */
import { http } from "@/api/http";
import { registerDevice, unregisterDevice } from "@/api/device";

jest.mock("@/api/http", () => ({ http: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));

const putMock = http.put as jest.Mock;
const postMock = http.post as jest.Mock;

const TOKEN = "fcm-token-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA-a1b2c3";

beforeEach(() => {
  putMock.mockReset();
  postMock.mockReset();
});

describe("registerDevice", () => {
  test("PUTs the body to /rider/me/device, and answers what the server answered", async () => {
    putMock.mockResolvedValue({ registered: true });
    await expect(registerDevice({ token: TOKEN, platform: "android", appVersion: "0.1.0" })).resolves.toEqual({ registered: true });
    expect(putMock).toHaveBeenCalledTimes(1);
    expect(putMock).toHaveBeenCalledWith("/rider/me/device", { token: TOKEN, platform: "android", appVersion: "0.1.0" });
  });

  test("the token is in the body and nowhere in the path", async () => {
    putMock.mockResolvedValue({ registered: true });
    await registerDevice({ token: TOKEN, platform: "android" });
    expect(putMock.mock.calls[0][0]).not.toContain(TOKEN);
    expect(putMock.mock.calls[0]).toHaveLength(2); // path, body — no query option to carry it either
  });

  test("a refusal is thrown to the caller", async () => {
    const refusal = Object.assign(new Error("That does not look like a device token."), { status: 400 });
    putMock.mockRejectedValue(refusal);
    await expect(registerDevice({ token: TOKEN, platform: "android" })).rejects.toBe(refusal);
  });
});

describe("unregisterDevice", () => {
  test("POSTs { token } to /rider/me/device/unregister (a POST: some clients drop a DELETE's body)", async () => {
    postMock.mockResolvedValue({ removed: true });
    await expect(unregisterDevice(TOKEN)).resolves.toEqual({ removed: true });
    expect(postMock).toHaveBeenCalledWith("/rider/me/device/unregister", { token: TOKEN }, undefined);
  });

  test("a token the caller does not hold is `removed: false`, passed through, not an error", async () => {
    postMock.mockResolvedValue({ removed: false });
    await expect(unregisterDevice("someone-elses-token-0000000000")).resolves.toEqual({ removed: false });
  });

  test("the abort signal sign-out gives it is handed to the HTTP layer", async () => {
    postMock.mockResolvedValue({ removed: true });
    const controller = new AbortController();
    await unregisterDevice(TOKEN, { signal: controller.signal });
    expect(postMock).toHaveBeenCalledWith("/rider/me/device/unregister", { token: TOKEN }, { signal: controller.signal });
  });

  test("a refusal is thrown to the caller (sign-out is the one that ignores it)", async () => {
    const refusal = Object.assign(new Error("Request failed (500)"), { status: 500 });
    postMock.mockRejectedValue(refusal);
    await expect(unregisterDevice(TOKEN)).rejects.toBe(refusal);
  });
});
