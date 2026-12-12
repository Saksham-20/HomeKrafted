/**
 * The location rules, and the one that reads backwards.
 *
 * `location is never a gate` is the headline and it is easy to keep. The
 * rule that is easy to *break* is `dismiss()`: it looks like it should
 * clear the stored location and it must not, and a port written from the
 * doc comment rather than the code gets it wrong in a way that only
 * shows up for people who had already answered the prompt once.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

import {
  LocationProvider,
  useLocation,
  type LocationValue,
} from "@/location/LocationContext";
import { TRICITY_CENTRE } from "@shared/geo";
import { setReporter } from "@/platform/reporter";

let value: LocationValue;

function Probe() {
  // Published from an effect, not from the render body. `react-hooks`
  // rejects the assign-during-render probe, and it is right to: a render
  // is allowed to run and be thrown away, so a spec reading a value
  // written there can assert against a render that never committed.
  const ctx = useLocation();
  useEffect(() => {
    value = ctx;
  }, [ctx]);
  return null;
}

async function mount(): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(
      <LocationProvider>
        <Probe />
      </LocationProvider>,
    );
  });
  return tree;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
    status: Location.PermissionStatus.GRANTED,
  } as never);
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue({
    coords: { latitude: 30.7419, longitude: 76.7906 },
  } as never);
});

test("knowing nothing is a settled state, not a pending one", async () => {
  await mount();
  // `ready` is what screens wait on. It must become true with no location
  // stored, or every browse screen holds a skeleton for ever on the most
  // common first launch there is.
  expect(value.ready).toBe(true);
  expect(value.coords).toBeUndefined();
  expect(value.source).toBe("none");
  expect(value.asked).toBe(false);
});

test("never falls back to the city centre", async () => {
  await mount();
  // Measured on the web: a TRICITY_CENTRE default planted an out-of-area
  // vendor at Chandigarh's exact centre, ~0 km from every buyer. Absent
  // coordinates must stay absent — the API returns the whole catalogue.
  expect(value.coords).toBeUndefined();
  expect(value.coords).not.toEqual(TRICITY_CENTRE);
});

test("a picked area is stored and read back", async () => {
  await mount();
  await act(async () => value.setArea("chd-sector-35"));
  expect(value.source).toBe("area");
  expect(value.area?.id).toBe("chd-sector-35");
  expect(value.coords).toBeDefined();
  expect(value.asked).toBe(true);
});

test("dismiss keeps the area already picked — it only records that we asked", async () => {
  // The one that reads backwards. `dismiss()` spreads the stored record
  // and forces `asked: true` alone; only the two GPS failure branches and
  // `clear()` write `source: "none"`. A port that "simplified" this into
  // `{ source: "none", asked: true }` wipes a stored sector every time
  // somebody closes the sheet.
  await mount();
  await act(async () => value.setArea("chd-sector-35"));
  const coords = value.coords;

  await act(async () => value.dismiss());

  expect(value.source).toBe("area");
  expect(value.area?.id).toBe("chd-sector-35");
  expect(value.coords).toEqual(coords);
  expect(value.asked).toBe(true);
});

test("dismiss with nothing stored records the ask and stays unlocated", async () => {
  await mount();
  await act(async () => value.dismiss());
  expect(value.asked).toBe(true);
  expect(value.source).toBe("none");
  expect(value.coords).toBeUndefined();
});

test("clear forgets the area AND asks again", async () => {
  // `asked: false` is the whole point of clear — it is the "change area"
  // affordance, so the next thing the buyer sees is the question.
  await mount();
  await act(async () => value.setArea("chd-sector-35"));
  await act(async () => value.clear());
  expect(value.source).toBe("none");
  expect(value.coords).toBeUndefined();
  expect(value.asked).toBe(false);
});

test("a granted fix is labelled with the nearest known area", async () => {
  await mount();
  let ok!: boolean;
  await act(async () => {
    ok = await value.requestDeviceLocation();
  });
  expect(ok).toBe(true);
  expect(value.source).toBe("gps");
  expect(value.coords).toEqual({ lat: 30.7419, lng: 76.7906 });
  // A pair of decimals is not a place. The header says a sector name.
  expect(value.area?.label).toBeTruthy();
});

test("a refused permission resolves false and offers the picker", async () => {
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
    status: Location.PermissionStatus.DENIED,
  } as never);
  await mount();
  let ok!: boolean;
  await act(async () => {
    ok = await value.requestDeviceLocation();
  });
  expect(ok).toBe(false);
  expect(value.source).toBe("none");
  expect(value.asked).toBe(true);
  // The copy points at the answer that still works. It never sends
  // anybody to Settings — picking a sector is a complete answer.
  expect(value.error).toMatch(/Pick your area/);
  expect(value.error).not.toMatch(/[Ss]ettings/);
});

test("a thrown fix is the same outcome as a refusal — it never rejects at the caller", async () => {
  // The throw is the subject, so the report is expected. Captured rather
  // than left to console.warn: a passing suite that prints a warning
  // teaches everybody to ignore warnings.
  const reported: unknown[] = [];
  setReporter((err) => void reported.push(err));
  jest.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error("no signal"));
  await mount();
  let ok!: boolean;
  await act(async () => {
    ok = await value.requestDeviceLocation();
  });
  expect(ok).toBe(false);
  expect(value.locating).toBe(false);
  expect(value.error).toMatch(/Pick your area/);
  // Swallowed at the caller, never swallowed outright — a fix that fails
  // for a reason nobody can see is the shape `docs/ERROR-HANDLING.md`
  // exists to stop.
  expect(reported).toHaveLength(1);
});

test("the stored area survives a remount", async () => {
  await mount();
  await act(async () => value.setArea("moh-phase-7"));
  await mount();
  expect(value.source).toBe("area");
  expect(value.area?.id).toBe("moh-phase-7");
});
