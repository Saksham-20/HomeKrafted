/**
 * `askForNotificationsOnce` (`src/push/askOnce.ts`) — the notification permission, asked in the
 * normal flow: once, after the rider's first successful Go online, only while the answer is still
 * open, and never in the way of going online.
 *
 * The rules, each written out by hand:
 *  - undetermined and never asked -> the "asked" stamp is written FIRST, then the OS dialog is shown
 *    (through `requestNotificationPermission`, which creates the `offers` channel before asking);
 *  - once ever: a second call does not ask again, even when the rider dismissed the dialog without
 *    choosing and the permission is still undetermined;
 *  - granted or denied already: nothing is asked and nothing is written;
 *  - a stamp that cannot be written means no dialog (never remembering is not a licence to ask every
 *    time), and one that cannot be read counts as asked;
 *  - it never throws, whatever fails underneath — going online must not depend on it;
 *  - a yes registers this phone for push at once; a no does not.
 * The Home-screen half (called after a successful go-online, not after a refused one, and harmless
 * when it fails) is in `test/home.spec.tsx`, "the notification ask after going online".
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { getNotificationPermission, requestNotificationPermission } from "@/permissions/health";
import { reportError } from "@/platform/reporter";
import { NOTIFICATION_ASKED_KEY, askForNotificationsOnce } from "@/push/askOnce";
import { registerDeviceIfPossible } from "@/push/register";

jest.mock("@/permissions/health", () => ({
  getNotificationPermission: jest.fn(),
  requestNotificationPermission: jest.fn(),
}));
jest.mock("@/push/register", () => ({ registerDeviceIfPossible: jest.fn(async () => ({ status: "registered" })) }));
jest.mock("@/platform/reporter", () => ({ reportError: jest.fn() }));

const readPermission = getNotificationPermission as jest.Mock;
const requestPermission = requestNotificationPermission as jest.Mock;
const register = registerDeviceIfPossible as jest.Mock;
const setItem = AsyncStorage.setItem as jest.Mock;

const NOW = new Date("2026-09-26T10:30:00.000Z");

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  readPermission.mockResolvedValue("undetermined");
  requestPermission.mockResolvedValue("granted");
  register.mockResolvedValue({ status: "registered" });
});

describe("the first time, while the answer is still open", () => {
  test("stamps 'asked' and then shows the OS dialog, once", async () => {
    const outcome = await askForNotificationsOnce(NOW);

    expect(outcome).toEqual({ asked: true, result: "granted" });
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(NOTIFICATION_ASKED_KEY).toBe("hkr_notification_asked_v1");
    expect(JSON.parse((await AsyncStorage.getItem(NOTIFICATION_ASKED_KEY)) as string)).toEqual({
      asked: true,
      at: "2026-09-26T10:30:00.000Z",
    });
  });

  test("the stamp is written BEFORE the dialog — a rider who closes the app with it open is not asked again on the next shift", async () => {
    await askForNotificationsOnce(NOW);

    const stampAt = setItem.mock.invocationCallOrder[setItem.mock.calls.findIndex(([key]) => key === NOTIFICATION_ASKED_KEY)];
    expect(stampAt).toBeLessThan(requestPermission.mock.invocationCallOrder[0]);
  });

  test("it reads the permission first and never prompts to find out (a read, then a stamp, then the ask)", async () => {
    await askForNotificationsOnce(NOW);

    expect(readPermission).toHaveBeenCalledTimes(1);
    expect(readPermission.mock.invocationCallOrder[0]).toBeLessThan(requestPermission.mock.invocationCallOrder[0]);
  });

  test("a no is reported as a no, and does not register the phone", async () => {
    requestPermission.mockResolvedValue("denied");

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: true, result: "denied" });

    expect(register).not.toHaveBeenCalled();
  });

  test("a yes registers this phone for push straight away — as an approved rider, which a successful go-online implies", async () => {
    await askForNotificationsOnce(NOW);

    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith({ approved: true });
  });

  test("a registration that fails is reported and changes nothing about the answer", async () => {
    register.mockRejectedValue(new Error("offline"));

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: true, result: "granted" });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(reportError).toHaveBeenCalledWith(expect.any(Error), { where: "push.register" });
  });
});

describe("once ever", () => {
  test("a second call does not ask again", async () => {
    await askForNotificationsOnce(NOW);
    requestPermission.mockClear();

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: false, reason: "already_asked" });

    expect(requestPermission).not.toHaveBeenCalled();
  });

  test("...even when the rider dismissed the dialog without choosing and the permission is still undetermined", async () => {
    requestPermission.mockResolvedValue("undetermined");
    await askForNotificationsOnce(NOW);
    requestPermission.mockClear();
    readPermission.mockResolvedValue("undetermined");

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: false, reason: "already_asked" });

    expect(requestPermission).not.toHaveBeenCalled();
  });

  test("...and across a restart: the stamp is in storage, not in memory", async () => {
    await AsyncStorage.setItem(NOTIFICATION_ASKED_KEY, JSON.stringify({ asked: true, at: "2026-09-01T00:00:00.000Z" }));

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: false, reason: "already_asked" });

    expect(requestPermission).not.toHaveBeenCalled();
    expect(readPermission).not.toHaveBeenCalled();
  });
});

describe("only while the answer is open", () => {
  test.each(["granted", "denied"] as const)("already %s: nothing is asked and nothing is written", async (state) => {
    readPermission.mockResolvedValue(state);

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: false, reason: "not_undetermined" });

    expect(requestPermission).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });

  test("a rider who denied earlier (Account -> Permissions) is left alone: the stamp is not needed, the state is the answer", async () => {
    readPermission.mockResolvedValue("denied");
    await askForNotificationsOnce(NOW);
    await askForNotificationsOnce(NOW);

    expect(requestPermission).not.toHaveBeenCalled();
  });
});

describe("it is never in the way", () => {
  test("a stamp that cannot be written means NO dialog — not being able to remember 'asked' is not a licence to ask every shift", async () => {
    setItem.mockRejectedValueOnce(new Error("disk full"));

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: false, reason: "could_not_record" });

    expect(requestPermission).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  test("a stamp that cannot be read counts as asked", async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error("disk"));

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: false, reason: "already_asked" });

    expect(requestPermission).not.toHaveBeenCalled();
  });

  test("a native call that throws is reported and swallowed — the promise resolves", async () => {
    requestPermission.mockRejectedValue(new Error("native module unavailable"));

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: false, reason: "error" });

    expect(reportError).toHaveBeenCalledWith(expect.any(Error), { where: "push.ask" });
  });

  test("a permission read that throws is reported and swallowed too", async () => {
    readPermission.mockRejectedValue(new Error("native module unavailable"));

    await expect(askForNotificationsOnce(NOW)).resolves.toEqual({ asked: false, reason: "error" });

    expect(requestPermission).not.toHaveBeenCalled();
  });
});
