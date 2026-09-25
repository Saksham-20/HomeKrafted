/**
 * What "press SOS" actually does — pulled out of `components/SosButton.tsx`
 * so it's testable without mounting a component or a real device. The
 * brief's own rule: "if it fails, still offer dial 112 — never block an
 * emergency on our server" (docs/RIDER-APP.md R5b). `send` and `dial` are
 * injected so a test can assert the fallback fires without a network
 * stack or `Linking` — the component wires the real `POST /rider/sos` and
 * `Linking.openURL('tel:112')`.
 *
 * The emergency contact (`Rider.emergencyPhone`, collected at onboarding
 * and already on `RiderMe`) is offered as a SECOND number, never instead
 * of 112 — a rider in danger needs the fastest path to help, and 112 is
 * always reachable with no server round trip at all.
 */
import type { SosRequest, SosResponse } from "@/api/types";

export interface SosDeps {
  send: (body: SosRequest) => Promise<SosResponse>;
  dial: (phoneNumber: string) => Promise<void> | void;
}

export type SosOutcome =
  | { sent: true; response: SosResponse }
  | { sent: false; dialed: true; error: string };

export const EMERGENCY_NUMBER = "112";

export async function triggerSos(body: SosRequest, deps: SosDeps): Promise<SosOutcome> {
  try {
    const response = await deps.send(body);
    return { sent: true, response };
  } catch (err) {
    // The server call failed — offline, the API down, anything. An
    // emergency does not wait on a retry loop: dial immediately.
    await deps.dial(EMERGENCY_NUMBER);
    return {
      sent: false,
      dialed: true,
      error: err instanceof Error ? err.message : "We couldn't reach Homekrafted just now.",
    };
  }
}
