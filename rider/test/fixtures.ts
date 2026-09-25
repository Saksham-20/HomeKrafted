/**
 * Fixture factories for the R4 specs. Not a spec file (jest matches
 * `*.spec.ts`), so importing it never registers tests. Expected values in
 * the specs are written out by hand; these only build the inputs.
 */
import type { RiderLegal, RiderMe, SupportTicket } from "@/api/types";

export function makeRiderMe(overrides: Partial<RiderMe> = {}): RiderMe {
  return {
    id: "r1",
    status: "approved",
    consents: {},
    documents: [],
    missingDocuments: [],
    cash: { balance: 0, limit: 1500, settlementMode: "deduct_from_payout" },
    deliveredCount: 0,
    isOnline: false,
    deletionRequestedAt: null,
    exitedAt: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeLegal(overrides: Partial<RiderLegal> = {}): RiderLegal {
  return {
    agreementVersion: "2026-09-25.1",
    privacyVersion: "2026-09-25.2",
    effectiveDate: "2026-09-25",
    agreementUrl: "https://homekrafted.in/rider/terms",
    privacyUrl: "https://homekrafted.in/rider/privacy",
    supportPhone: "+91 98765 43210",
    emergencyPhone: "112",
    ...overrides,
  };
}

export function makeTicket(overrides: Partial<SupportTicket> = {}): SupportTicket {
  return {
    id: "t1",
    userId: "u1",
    subject: "Cash or a deposit: my deposit is missing",
    channel: "chat",
    status: "open",
    category: "cash_deposit",
    createdAt: "2026-09-25T09:00:00.000Z",
    updatedAt: "2026-09-25T09:00:00.000Z",
    messages: [
      { id: "m1", ticketId: "t1", sender: "user", body: "my deposit is missing", createdAt: "2026-09-25T09:00:00.000Z" },
    ],
    ...overrides,
  };
}
