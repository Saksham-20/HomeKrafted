/**
 * The zone and delivery admin calls (R4 web) — `admin-zones.ts` and
 * `admin-deliveries.ts`.
 *
 * **Real mode** is a thin transport, so what is pinned is the contract the
 * screens depend on: which path, query and body go out, that a 404 on one
 * delivery is "no such delivery" while every other failure still throws, and
 * — the M36 rule — that a refusal comes back as a rejection carrying the
 * server's sentence, because that sentence is the only thing telling an
 * operator what to do next.
 *
 * **Mock mode has no riders and invents none**: reads answer empty and every
 * write is refused with a 501, without touching the network.
 */

let mockMode = false;

jest.mock("./http", () => {
  const actual = jest.requireActual("./http");
  return {
    ...actual,
    isMockMode: () => mockMode,
    http: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn() },
  };
});

import { ApiError, http } from "./http";
import {
  cancelDelivery,
  createDelivery,
  findVendorsByName,
  getDelivery,
  listApprovedRiders,
  listDeliveries,
  markDeliveryDelivered,
  reassignDelivery,
  searchMarketplaceOrders,
} from "./admin-deliveries";
import { createZone, getZoneCoverage, getZoneGrid, listZones, setZoneCells, updateZone } from "./admin-zones";

const get = http.get as jest.MockedFunction<typeof http.get>;
const post = http.post as jest.MockedFunction<typeof http.post>;
const patch = http.patch as jest.MockedFunction<typeof http.patch>;
const put = http.put as jest.MockedFunction<typeof http.put>;

beforeEach(() => {
  mockMode = false;
  get.mockReset();
  post.mockReset();
  patch.mockReset();
  put.mockReset();
});

describe("zones, real mode", () => {
  it("reads every zone from GET /admin/riders/zones", async () => {
    get.mockResolvedValueOnce([]);
    await expect(listZones()).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith("/admin/riders/zones");
  });

  it("creates with POST and the whole input", async () => {
    const input = { name: "Mohali", city: "Mohali", centerLat: 30.7, centerLng: 76.7, radiusKm: 6 };
    post.mockResolvedValueOnce({ id: "z1", ...input });
    await createZone(input);
    expect(post).toHaveBeenCalledWith("/admin/riders/zones", input);
  });

  it("edits with PATCH to the zone's own path, escaping the id", async () => {
    patch.mockResolvedValueOnce({ id: "z 1" });
    await updateZone("z 1", { isActive: false });
    expect(patch).toHaveBeenCalledWith("/admin/riders/zones/z%201", { isActive: false });
  });

  it("lets a duplicate name reach the screen with its sentence", async () => {
    post.mockRejectedValueOnce(new ApiError(409, "CONFLICT", 'A zone named "Mohali" already exists.'));
    await expect(createZone({ name: "Mohali", city: "Mohali", centerLat: 30.7, centerLng: 76.7, radiusKm: 6 })).rejects.toMatchObject({
      status: 409,
      message: 'A zone named "Mohali" already exists.',
    });
  });

  it("lets a validation refusal on an edit reach the screen too", async () => {
    patch.mockRejectedValueOnce(new ApiError(400, "BAD_REQUEST", "centerLat must not be greater than 32"));
    await expect(updateZone("z1", { centerLat: 90 })).rejects.toThrow("centerLat must not be greater than 32");
  });
});

describe("zone cells, real mode (R7)", () => {
  it("reads the grid from GET /admin/riders/zones/grid and hands back the server's outlines untouched", async () => {
    const answer = {
      cells: [{ cell: "861aaaaa1ffffff", center: { lat: 30.7, lng: 76.7 }, boundary: [{ lat: 30.71, lng: 76.7 }], zoneId: null }],
    };
    get.mockResolvedValueOnce(answer);
    await expect(getZoneGrid()).resolves.toEqual(answer);
    expect(get).toHaveBeenCalledWith("/admin/riders/zones/grid");
  });

  it("reads coverage from GET /admin/riders/zones/coverage", async () => {
    const answer = {
      cellsDecide: false,
      activeZones: 2,
      cellsHeld: 14,
      kitchensOutside: [{ vendorId: "v1", name: "Sharma Kitchen", location: "Sector 22, Chandigarh" }],
      kitchensOutsideTotal: 1,
      unzonedOpenJobs: 0,
    };
    get.mockResolvedValueOnce(answer);
    await expect(getZoneCoverage()).resolves.toEqual(answer);
    expect(get).toHaveBeenCalledWith("/admin/riders/zones/coverage");
  });

  it("replaces a zone's cells with PUT to its own path, escaping the id and sending the whole set as { cells }", async () => {
    put.mockResolvedValueOnce({ id: "z 1", cellCount: 2 });
    await setZoneCells("z 1", ["861aaaaa1ffffff", "861aaaaa2ffffff"]);
    expect(put).toHaveBeenCalledWith("/admin/riders/zones/z%201/cells", { cells: ["861aaaaa1ffffff", "861aaaaa2ffffff"] });
  });

  it("sends an empty list as an answer — taking every cell out is a real request, not a missing one", async () => {
    put.mockResolvedValueOnce({ id: "z1", cellCount: 0 });
    await setZoneCells("z1", []);
    expect(put).toHaveBeenCalledWith("/admin/riders/zones/z1/cells", { cells: [] });
  });

  it("lets the 409 that names the holding zones reach the screen word for word", async () => {
    const sentence = 'Some of those cells already belong to "Manimajra" and "Kharar". Take them out of those zones first.';
    put.mockRejectedValueOnce(new ApiError(409, "CONFLICT", sentence));
    await expect(setZoneCells("z1", ["861aaaaa1ffffff"])).rejects.toMatchObject({ status: 409, message: sentence });
  });

  it("lets a 400 and a 404 through too — a write that reports nothing has discarded the only explanation", async () => {
    put.mockRejectedValueOnce(new ApiError(400, "BAD_REQUEST", "A zone can hold at most 250 cells."));
    await expect(setZoneCells("z1", [])).rejects.toMatchObject({ status: 400 });
    put.mockRejectedValueOnce(new ApiError(404, "NOT_FOUND", "Zone not found"));
    await expect(setZoneCells("nope", [])).rejects.toMatchObject({ status: 404, message: "Zone not found" });
  });

  it("lets a failed read of the grid or coverage reject, so the screen can say it could not tell", async () => {
    get.mockRejectedValueOnce(new ApiError(500, "ERROR", "Something went wrong."));
    await expect(getZoneGrid()).rejects.toMatchObject({ status: 500 });
    get.mockRejectedValueOnce(new ApiError(0, "NETWORK", "Could not reach the server."));
    await expect(getZoneCoverage()).rejects.toMatchObject({ status: 0 });
  });
});

describe("deliveries, real mode", () => {
  it("lists with the status, page and page size as query parameters", async () => {
    get.mockResolvedValueOnce({ items: [], page: 2, pageSize: 25, total: 0 });
    await listDeliveries({ status: "failed", page: 2, pageSize: 25 });
    expect(get).toHaveBeenCalledWith("/admin/deliveries", {
      query: { group: undefined, status: "failed", page: 2, pageSize: 25 },
    });
  });

  it("asks for a whole queue group in one request (S-5), and sends no status beside it", async () => {
    get.mockResolvedValueOnce({ items: [], page: 1, pageSize: 25, total: 0 });
    await listDeliveries({ group: "needs_hand", page: 1, pageSize: 25 });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith("/admin/deliveries", {
      query: { group: "needs_hand", status: undefined, page: 1, pageSize: 25 },
    });
  });

  it("hands back the server's summary and each row's order number and needsHand flag untouched", async () => {
    const answer = {
      items: [{ id: "d1", jobNumber: "HKD-1", orderNumber: "HK2042", needsHand: true, status: "unassigned" }],
      page: 1,
      pageSize: 25,
      total: 1,
      summary: { needsHand: 1, active: 2, delivered: 3, cancelled: 4 },
    };
    get.mockResolvedValueOnce(answer);
    await expect(listDeliveries({ group: "needs_hand" })).resolves.toEqual(answer);
  });

  it("answers 'no such delivery' for a 404 and only for a 404", async () => {
    get.mockRejectedValueOnce(new ApiError(404, "NOT_FOUND", "Delivery not found."));
    await expect(getDelivery("d1")).resolves.toBeUndefined();

    get.mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "Not your section."));
    await expect(getDelivery("d1")).rejects.toMatchObject({ status: 403 });

    get.mockRejectedValueOnce(new ApiError(500, "ERROR", "Something went wrong."));
    await expect(getDelivery("d1")).rejects.toMatchObject({ status: 500 });
  });

  it("despatches with the order id and kitchen id, as it always did", async () => {
    post.mockResolvedValueOnce([]);
    await createDelivery({ orderId: "o1", vendorId: "v1" });
    expect(post).toHaveBeenCalledWith("/admin/deliveries", { orderId: "o1", vendorId: "v1" });
  });

  it("despatches by the order number alone, with no kitchen — the server picks it when there is one (S-5)", async () => {
    post.mockResolvedValueOnce([]);
    await createDelivery({ orderNumber: "HK2042" });
    expect(post).toHaveBeenCalledWith("/admin/deliveries", { orderNumber: "HK2042" });
  });

  it("adds the kitchen once one has been chosen", async () => {
    post.mockResolvedValueOnce([]);
    await createDelivery({ orderNumber: "HK2042", vendorId: "v2" });
    expect(post).toHaveBeenCalledWith("/admin/deliveries", { orderNumber: "HK2042", vendorId: "v2" });
  });

  it("reassigns to a named rider with a riderId, and back to the queue with an empty body", async () => {
    post.mockResolvedValue({});
    await reassignDelivery("d1", "r1");
    await reassignDelivery("d1");
    expect(post).toHaveBeenNthCalledWith(1, "/admin/deliveries/d1/reassign", { riderId: "r1" });
    expect(post).toHaveBeenNthCalledWith(2, "/admin/deliveries/d1/reassign", {});
  });

  it("sends the reason for a cancel and for a hand-marked delivery", async () => {
    post.mockResolvedValue({});
    await cancelDelivery("d1", "Kitchen closed");
    await markDeliveryDelivered("d1", "Buyer lost their phone");
    expect(post).toHaveBeenNthCalledWith(1, "/admin/deliveries/d1/cancel", { reason: "Kitchen closed" });
    expect(post).toHaveBeenNthCalledWith(2, "/admin/deliveries/d1/override-deliver", { reason: "Buyer lost their phone" });
  });

  describe("marking a delivery delivered, and the cash answer (R4 round 4)", () => {
    const path = "/admin/deliveries/d1/override-deliver";

    it("sends only the reason when there is no cash question, and leaves the key out rather than sending it undefined", async () => {
      post.mockResolvedValue({});
      await markDeliveryDelivered("d1", "Buyer lost their phone");
      expect(post).toHaveBeenCalledTimes(1);
      const [calledPath, body] = post.mock.calls[0];
      expect(calledPath).toBe(path);
      expect(body).toEqual({ reason: "Buyer lost their phone" });
      // toEqual treats a key holding undefined as missing; the wire body must not carry the key at all.
      expect(body).not.toHaveProperty("cashCollected");
    });

    it("sends cashCollected: true when the rider collected the cash", async () => {
      post.mockResolvedValue({});
      await markDeliveryDelivered("d1", "Buyer lost their phone", true);
      expect(post).toHaveBeenCalledWith(path, { reason: "Buyer lost their phone", cashCollected: true });
    });

    it("sends cashCollected: false — the key is present — when no cash was collected", async () => {
      post.mockResolvedValue({});
      await markDeliveryDelivered("d1", "Buyer lost their phone", false);
      const [, body] = post.mock.calls[0];
      // The server refuses a cash delivery with no answer, so `false` must not vanish as if it were absence.
      expect(body).toHaveProperty("cashCollected", false);
      expect(body).toEqual({ reason: "Buyer lost their phone", cashCollected: false });
    });

    it("lets the server's own sentence reach the screen when the cash answer is refused", async () => {
      const sentence =
        "This delivery has ₹800.00 to collect in cash. Say whether the rider collected the cash: send cashCollected as true if they did (it goes on their cash balance) or false if they did not.";
      post.mockRejectedValueOnce(new ApiError(400, "BAD_REQUEST", sentence));
      await expect(markDeliveryDelivered("d1", "x")).rejects.toMatchObject({ status: 400, message: sentence });

      const noRider = "There is no rider to record it against: this delivery has no rider.";
      post.mockRejectedValueOnce(new ApiError(400, "BAD_REQUEST", noRider));
      await expect(markDeliveryDelivered("d1", "x", true)).rejects.toThrow(noRider);
    });
  });

  it("lets the server's refusal reach the screen instead of swallowing it", async () => {
    post.mockRejectedValueOnce(new ApiError(409, "CONFLICT", 'This delivery is "delivered" and can no longer be reassigned.'));
    await expect(reassignDelivery("d1", "r1")).rejects.toThrow('This delivery is "delivered" and can no longer be reassigned.');

    post.mockRejectedValueOnce(new ApiError(409, "CONFLICT", "This delivery has already moved on."));
    await expect(markDeliveryDelivered("d1", "x")).rejects.toMatchObject({ status: 409 });

    post.mockRejectedValueOnce(new ApiError(400, "BAD_REQUEST", "This order has no lines from this kitchen."));
    await expect(createDelivery({ orderId: "o1", vendorId: "v9" })).rejects.toThrow("This order has no lines from this kitchen.");
  });

  it("lets the ambiguity sentence and the not-live refusal reach the screen as the server wrote them", async () => {
    const ambiguous = "HK2042 has parcels from more than one kitchen: Sweet Tooth, Home Bakes. Say which one.";
    post.mockRejectedValueOnce(new ApiError(400, "BAD_REQUEST", ambiguous));
    await expect(createDelivery({ orderNumber: "HK2042" })).rejects.toMatchObject({ status: 400, message: ambiguous });

    const notLive = "HK2042 is cancelled, so there is nothing to deliver.";
    post.mockRejectedValueOnce(new ApiError(409, "CONFLICT", notLive));
    await expect(createDelivery({ orderNumber: "HK2042" })).rejects.toMatchObject({ status: 409, message: notLive });
  });

  it("asks for approved riders, one full page", async () => {
    get.mockResolvedValueOnce({ items: [], page: 1, pageSize: 100, total: 0 });
    await listApprovedRiders();
    expect(get).toHaveBeenCalledWith("/admin/riders", { query: { status: "approved", pageSize: 100 } });
  });

  it("passes what was typed as q, so a rider beyond the first hundred can be found — still approved only", async () => {
    get.mockResolvedValueOnce({ items: [], page: 1, pageSize: 100, total: 0 });
    await listApprovedRiders({ q: "ravi" });
    expect(get).toHaveBeenCalledWith("/admin/riders", { query: { status: "approved", pageSize: 100, q: "ravi" } });
  });

  it("hands the caller's abort signal to the request, so a superseded search is cancelled", async () => {
    get.mockResolvedValueOnce({ items: [], page: 1, pageSize: 100, total: 0 });
    const controller = new AbortController();
    await listApprovedRiders({ q: "ravi", signal: controller.signal });
    expect(get.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });
});

describe("the create-a-delivery lookups, real mode", () => {
  it("searches marketplace orders by reference and returns the rows", async () => {
    get.mockResolvedValueOnce({ items: [{ id: "marketplace:o1", reference: "HK2042" }], total: 1 });
    await expect(searchMarketplaceOrders("HK2042")).resolves.toEqual([{ id: "marketplace:o1", reference: "HK2042" }]);
    expect(get).toHaveBeenCalledWith("/admin/orders", { query: { type: "marketplace", q: "HK2042", pageSize: 10 } });
  });

  it("finds kitchens by name from the public list, with no session", async () => {
    get.mockResolvedValueOnce([{ id: "v1", name: "Sweet Tooth", slug: "sweet-tooth", location: "Sector 35, Chandigarh" }]);
    await expect(findVendorsByName("Sweet Tooth")).resolves.toEqual([
      { id: "v1", name: "Sweet Tooth", slug: "sweet-tooth", location: "Sector 35, Chandigarh" },
    ]);
    expect(get).toHaveBeenCalledWith("/vendors", { auth: false, query: { q: "Sweet Tooth" } });
  });
});

describe("mock mode — no riders, and none invented", () => {
  beforeEach(() => {
    mockMode = true;
  });

  it("answers every read empty without asking a server", async () => {
    await expect(listZones()).resolves.toEqual([]);
    await expect(getZoneGrid()).resolves.toEqual({ cells: [] });
    await expect(getZoneCoverage()).resolves.toEqual({
      cellsDecide: false,
      activeZones: 0,
      cellsHeld: 0,
      kitchensOutside: [],
      kitchensOutsideTotal: 0,
      unzonedOpenJobs: 0,
    });
    await expect(listDeliveries()).resolves.toMatchObject({
      items: [],
      total: 0,
      summary: { needsHand: 0, active: 0, delivered: 0, cancelled: 0 },
    });
    await expect(getDelivery("d1")).resolves.toBeUndefined();
    await expect(listApprovedRiders()).resolves.toMatchObject({ items: [], total: 0 });
    await expect(searchMarketplaceOrders("HK2042")).resolves.toEqual([]);
    await expect(findVendorsByName("Sweet Tooth")).resolves.toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });

  it("refuses every write with a 501 that says why", async () => {
    const writes: Array<() => Promise<unknown>> = [
      () => createZone({ name: "x", city: "y", centerLat: 30, centerLng: 76, radiusKm: 6 }),
      () => updateZone("z1", { isActive: false }),
      () => setZoneCells("z1", ["861aaaaa1ffffff"]),
      () => createDelivery({ orderId: "o1", vendorId: "v1" }),
      () => reassignDelivery("d1", "r1"),
      () => cancelDelivery("d1", "x"),
      () => markDeliveryDelivered("d1", "x"),
    ];
    for (const write of writes) {
      await expect(write()).rejects.toMatchObject({ status: 501, code: "MOCK_UNSUPPORTED" });
    }
    expect(post).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });
});
