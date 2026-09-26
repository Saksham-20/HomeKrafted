/**
 * `GET /rider/me/export`'s shape (R4, DPDP right of access) — a rider's
 * **own** data, assembled from plain rows the service has already narrowed.
 *
 * **What is deliberately absent, and why this file is scanned.** The export
 * is a file a person may keep, forward, or lose. It must never carry:
 *  - a storage key or path (KYC photos live outside `/uploads`, and no
 *    response has ever returned where — D11),
 *  - a buyer's name, phone, address or delivery instructions (D13/D14 —
 *    their data, not the rider's),
 *  - a kitchen's pickup address (M36b — a home cook's home address),
 *  - a delivery OTP (the buyer's proof, read out to a rider, never handed
 *    back by an API),
 *  - anybody else's identity at all (an admin who decided something is a
 *    timestamp, not a name),
 *  - a push registration token (R6a — whoever holds one can send to the
 *    rider's phone, so the export says *that* a device is registered and never
 *    the credential that makes it work).
 *
 * **What is deliberately present, and why (R4 round 3).** The rider's own
 * **location**: where the app last saw them, the position on each SOS alert
 * and on each proof photo, and a *summary* of the trail still held (how many
 * points, from when to when, and how long they are kept) — plus their
 * delivery-code attempt counts. The privacy notice promises a copy of "your
 * data" and lists precise location first among what is collected; an export
 * that said nothing about it was a copy of everything except the one thing a
 * rider would most want to check. It is the rider's own, delivered only to
 * them (authenticated, `no-store`, three an hour) in a file that already holds
 * their home address, PAN and bank account, so it adds no exposure of a kind
 * the file does not already carry.
 *
 * **The trail itself is summarised, never listed, and that is a limit of the
 * app, not a judgement about the data.** The app pretty-prints this whole
 * document into one string and hands it to the OS share sheet
 * (`rider/src/account/shareExport.ts`), and an Android intent carries about a
 * megabyte at most. A rider online a few hours a day sends tens of thousands of
 * pings in the 30 days they are kept; listed here they would make the export
 * fail for exactly the riders who have the most data. `notIncluded` says so,
 * and how to ask for the rest, inside the file. The other two things a file
 * like this cannot hold — the KYC photographs and the buyers' and kitchens'
 * photos and details — are named there too, so the copy says for itself what
 * it is not.
 *
 * The defence is **structural, twice**. This mapper takes explicit,
 * already-narrow row types and copies named fields — it cannot serialise a
 * column it was never handed — and `rider-export-privacy.spec.ts` fails the
 * build if any of the names above appears in this file or in the service's
 * queries. The rider's own phone arrives as `mobile` for exactly that
 * reason: the spec bans the bare word `phone` here, because every other
 * phone number a rider ever sees belongs to somebody else.
 *
 * Pure: `generatedAt` is passed in (the M12 rule).
 */

export interface ExportRider {
  id: string;
  status: string;
  statusNote: string | null;
  fullName: string | null;
  dateOfBirth: Date | null;
  gender: string | null;
  email: string | null;
  homeLine1: string | null;
  homeLine2: string | null;
  homeCity: string | null;
  homePincode: string | null;
  languages: string[];
  emergencyName: string | null;
  emergencyRelation: string | null;
  emergencyPhone: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
  dlNumber: string | null;
  dlExpiry: Date | null;
  aadhaarLast4: string | null;
  panNumber: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  upiId: string | null;
  tshirtSize: string | null;
  cashLimit: unknown;
  settlementMode: string;
  submittedAt: Date | null;
  approvedAt: Date | null;
  deletionRequestedAt: Date | null;
  exitedAt: Date | null;
  deliveredCount: number;
  rating: unknown;
  /** Where the app last saw them — the newest accepted ping. */
  lastLat: number | null;
  lastLng: number | null;
  lastLocationAt: Date | null;
  agreementVersion: string | null;
  agreementAcceptedAt: Date | null;
  privacyVersion: string | null;
  privacyAcceptedAt: Date | null;
  locationConsentAt: Date | null;
  bgvConsentAt: Date | null;
  createdAt: Date;
}

export interface ExportDocument {
  kind: string;
  status: string;
  uploadedAt: Date;
}

export interface ExportJob {
  id: string;
  jobNumber: string;
  orderRef: string | null;
  status: string;
  pickupArea: string;
  dropArea: string;
  distanceKm: number | null;
  codAmount: unknown;
  basePay: unknown;
  distancePay: unknown;
  waitPay: unknown;
  incentivePay: unknown;
  totalPay: unknown;
  offeredAt: Date | null;
  acceptedAt: Date | null;
  arrivedPickupAt: Date | null;
  pickedUpAt: Date | null;
  arrivedDropAt: Date | null;
  deliveredAt: Date | null;
  cancelReason: string | null;
  failureReason: string | null;
  /** How many delivery codes were tried at the drop — a count, never the code. */
  otpAttempts: number;
  createdAt: Date;
}

/** What is held of the rider's ping trail — a count and its span, never the points (see the file comment). */
export interface ExportPingSummary {
  count: number;
  oldest: Date | null;
  newest: Date | null;
}

/**
 * That a photo was taken at a stage of a delivery, and when — never the photo
 * or where it is stored: it shows a buyer's door or a kitchen, which is their
 * information as much as the rider's.
 */
export interface ExportProof {
  jobId: string;
  stage: string;
  lat: number | null;
  lng: number | null;
  takenAt: Date;
}

export interface ExportCashEntry {
  id: string;
  type: string;
  amount: unknown;
  note: string | null;
  jobId: string | null;
  createdAt: Date;
}

export interface ExportDeposit {
  id: string;
  amount: unknown;
  utr: string;
  status: string;
  note: string | null;
  decidedAt: Date | null;
  createdAt: Date;
}

export interface ExportPayout {
  id: string;
  periodStart: Date;
  periodEnd: Date;
  earnings: unknown;
  cashDeducted: unknown;
  adjustments: unknown;
  net: unknown;
  status: string;
  reference: string | null;
  paidAt: Date | null;
  createdAt: Date;
}

export interface ExportSos {
  id: string;
  status: string;
  /** Where the rider was when they pressed it, or null when no position was known. */
  lat: number | null;
  lng: number | null;
  createdAt: Date;
}

export interface ExportTicket {
  id: string;
  subject: string;
  category: string | null;
  status: string;
  createdAt: Date;
}

/**
 * A phone registered for push: which kind, which app build, when it registered
 * and when it was last heard from. **Never the registration token** — it is a
 * credential-shaped identifier (whoever holds it can send to that phone), and it
 * is not read here, not selected by the service and not a key in the output
 * (`rider-export-privacy.spec.ts` checks all three).
 */
export interface ExportDevice {
  platform: string;
  appVersion: string | null;
  registeredAt: Date;
  lastSeenAt: Date;
}

export interface RiderExportInput {
  generatedAt: Date;
  rider: ExportRider;
  /** The rider's own sign-in number — see the file comment on why it is not called `phone`. */
  mobile: string | null;
  /** Their own zone's name, or null. */
  zoneName: string | null;
  documents: ExportDocument[];
  jobs: ExportJob[];
  proofs: ExportProof[];
  locationSummary: ExportPingSummary;
  /** How long pings are kept (`PING_RETENTION_DAYS`) — passed in so the file says it. */
  locationRetentionDays: number;
  cashEntries: ExportCashEntry[];
  deposits: ExportDeposit[];
  payouts: ExportPayout[];
  sosEvents: ExportSos[];
  supportTickets: ExportTicket[];
  devices: ExportDevice[];
}

/**
 * What the file cannot carry, said in the file. Plain sentences — a person
 * reads them, and a regulator handed the file reads them too. The words are
 * chosen to stay clear of the identifiers the privacy spec scans for.
 */
const NOT_INCLUDED = [
  'The photographs you uploaded for your identity and licence checks. They are held securely and are not copied into this file; the documents section above lists which ones we hold and what became of each. Ask Homekrafted support if you want to see them.',
  'The photographs taken at pickup and at the door. They show a kitchen and a buyer’s home, so they are those people’s information as well as yours. The proofs section lists when each was taken.',
  'Your location history. Every position the app sent from your device while you were online is kept for a limited time and then deleted; the location section above says how many points we hold and from when to when. They are not listed here because they can run to many thousands. Ask Homekrafted support if you want them.',
  'Anything about the buyers you delivered to, the kitchens you collected from, or other riders: their names, contact details and addresses. Only the areas of your deliveries are shown.',
  'The notification tokens for your devices. They are what lets us send to a device, so they are treated like a password and are not copied into this file; the devices section above lists which devices are registered, which app version each runs, and when each was last seen.',
];

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);
const isoDay = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** A `Decimal` (or number) as the rupee number every other rider money field uses; `null` stays `null`. */
function money(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return Number(value);
}

export function mapRiderExport(input: RiderExportInput) {
  const { rider } = input;

  return {
    generatedAt: input.generatedAt.toISOString(),

    profile: {
      id: rider.id,
      status: rider.status,
      statusNote: rider.statusNote,
      fullName: rider.fullName,
      dateOfBirth: isoDay(rider.dateOfBirth),
      gender: rider.gender,
      email: rider.email,
      mobile: input.mobile,
      homeLine1: rider.homeLine1,
      homeLine2: rider.homeLine2,
      homeCity: rider.homeCity,
      homePincode: rider.homePincode,
      languages: rider.languages,
      emergencyName: rider.emergencyName,
      emergencyRelation: rider.emergencyRelation,
      emergencyPhone: rider.emergencyPhone,
      vehicleType: rider.vehicleType,
      vehicleNumber: rider.vehicleNumber,
      dlNumber: rider.dlNumber,
      dlExpiry: isoDay(rider.dlExpiry),
      // Only ever the last four — that is all that is stored (D12).
      aadhaarLast4: rider.aadhaarLast4,
      panNumber: rider.panNumber,
      bankAccountName: rider.bankAccountName,
      bankAccountNumber: rider.bankAccountNumber,
      bankIfsc: rider.bankIfsc,
      upiId: rider.upiId,
      tshirtSize: rider.tshirtSize,
      zoneName: input.zoneName,
      cashLimit: money(rider.cashLimit),
      settlementMode: rider.settlementMode,
      deliveredCount: rider.deliveredCount,
      rating: money(rider.rating),
      submittedAt: iso(rider.submittedAt),
      approvedAt: iso(rider.approvedAt),
      deletionRequestedAt: iso(rider.deletionRequestedAt),
      exitedAt: iso(rider.exitedAt),
      createdAt: rider.createdAt.toISOString(),
    },

    consents: {
      agreementVersion: rider.agreementVersion,
      agreementAcceptedAt: iso(rider.agreementAcceptedAt),
      privacyVersion: rider.privacyVersion,
      privacyAcceptedAt: iso(rider.privacyAcceptedAt),
      locationConsentAt: iso(rider.locationConsentAt),
      bgvConsentAt: iso(rider.bgvConsentAt),
    },

    // The fact that a document exists and what became of it — never the
    // file, and never where the file is.
    documents: input.documents.map((doc) => ({
      kind: doc.kind,
      status: doc.status,
      uploadedAt: doc.uploadedAt.toISOString(),
    })),

    jobs: input.jobs.map((job) => ({
      id: job.id,
      jobNumber: job.jobNumber,
      orderRef: job.orderRef,
      status: job.status,
      pickupArea: job.pickupArea,
      dropArea: job.dropArea,
      distanceKm: job.distanceKm,
      codAmount: money(job.codAmount),
      basePay: money(job.basePay),
      distancePay: money(job.distancePay),
      waitPay: money(job.waitPay),
      incentivePay: money(job.incentivePay),
      totalPay: money(job.totalPay),
      offeredAt: iso(job.offeredAt),
      acceptedAt: iso(job.acceptedAt),
      arrivedPickupAt: iso(job.arrivedPickupAt),
      pickedUpAt: iso(job.pickedUpAt),
      arrivedDropAt: iso(job.arrivedDropAt),
      deliveredAt: iso(job.deliveredAt),
      cancelReason: job.cancelReason,
      failureReason: job.failureReason,
      deliveryCodeAttempts: job.otpAttempts,
      createdAt: job.createdAt.toISOString(),
    })),

    proofs: input.proofs.map((proof) => ({
      jobId: proof.jobId,
      stage: proof.stage,
      lat: proof.lat,
      lng: proof.lng,
      takenAt: proof.takenAt.toISOString(),
    })),

    location: {
      lastKnown:
        rider.lastLat !== null && rider.lastLng !== null
          ? { lat: rider.lastLat, lng: rider.lastLng, recordedAt: iso(rider.lastLocationAt) }
          : null,
      retentionDays: input.locationRetentionDays,
      pingsHeld: input.locationSummary.count,
      oldestPingAt: iso(input.locationSummary.oldest),
      newestPingAt: iso(input.locationSummary.newest),
    },

    cashEntries: input.cashEntries.map((entry) => ({
      id: entry.id,
      type: entry.type,
      amount: money(entry.amount),
      note: entry.note,
      jobId: entry.jobId,
      createdAt: entry.createdAt.toISOString(),
    })),

    deposits: input.deposits.map((deposit) => ({
      id: deposit.id,
      amount: money(deposit.amount),
      utr: deposit.utr,
      status: deposit.status,
      note: deposit.note,
      decidedAt: iso(deposit.decidedAt),
      createdAt: deposit.createdAt.toISOString(),
    })),

    payouts: input.payouts.map((payout) => ({
      id: payout.id,
      periodStart: payout.periodStart.toISOString(),
      periodEnd: payout.periodEnd.toISOString(),
      earnings: money(payout.earnings),
      cashDeducted: money(payout.cashDeducted),
      adjustments: money(payout.adjustments),
      net: money(payout.net),
      status: payout.status,
      reference: payout.reference,
      paidAt: iso(payout.paidAt),
      createdAt: payout.createdAt.toISOString(),
    })),

    // Where the rider was is theirs, and it is held. The admin who closed the
    // alert, and what they wrote when they did, are not — those are somebody
    // else's, and are not part of this input at all.
    sosEvents: input.sosEvents.map((sos) => ({
      id: sos.id,
      status: sos.status,
      lat: sos.lat,
      lng: sos.lng,
      createdAt: sos.createdAt.toISOString(),
    })),

    supportTickets: input.supportTickets.map((ticket) => ({
      id: ticket.id,
      subject: ticket.subject,
      category: ticket.category,
      status: ticket.status,
      createdAt: ticket.createdAt.toISOString(),
    })),

    // Which devices are registered for push and when each was last heard from — the fact of the
    // registration, never the token that makes it work (see `ExportDevice`).
    devices: input.devices.map((device) => ({
      platform: device.platform,
      appVersion: device.appVersion,
      registeredAt: device.registeredAt.toISOString(),
      lastSeenAt: device.lastSeenAt.toISOString(),
    })),

    notIncluded: NOT_INCLUDED,
  };
}

export type RiderExport = ReturnType<typeof mapRiderExport>;
