/**
 * The digital ID card's QR payload — pure. A fixed, parseable prefix plus
 * the rider's id, never the bare id, so an admin scanner (or anybody who
 * finds a screenshot) can tell a Homekrafted rider QR from something else
 * scanned by mistake. No photo — the API never returns the selfie
 * (docs/RIDER-APP.md R5c: "photo = selfie is NOT returned by API").
 */
export function riderIdQrPayload(riderId: string): string {
  return `HKR:${riderId}`;
}
