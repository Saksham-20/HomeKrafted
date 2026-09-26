import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RiderPaySettings } from './rider-pay';
import { DEFAULT_EMERGENCY_PHONE } from './legal-versions';

/**
 * The dispatch/pay tuning knobs — `PlatformSetting` rows under the
 * `rider.` prefix, read the same way `AdminSettingsService` reads
 * everything else: missing rows fall back to defaults, so a database
 * that has never had one written behaves exactly like the constants it
 * replaces.
 *
 * **The nine numbers are deliberately not folded into
 * `AdminSettingsService`'s typed `PlatformSettings`.** That interface
 * backs the general `/admin/settings` screen (`UpdateSettingsDto`), and
 * these are dispatch internals an operator tunes far more rarely than a
 * commission rate — putting them on the same screen before there is a
 * reason to would be exposing knobs nobody asked to see yet. The
 * underlying mechanism is identical (`PlatformSetting.key -> value`,
 * defaulted, string-encoded), and a `rider.*`-scoped admin surface can
 * read/write these same rows later without a schema change.
 *
 * **The three *contact* settings are on that screen** (R4 round 2):
 * `rider.supportPhone`, `rider.emergencyPhone` and `rider.companyUpiId`
 * are what a rider's Help, SOS and cash screens show, an operator has to
 * be able to set them without a database session, and until they could,
 * nothing in the product wrote those rows at all. They are read below and
 * written by `AdminSettingsService.update` (validated by
 * `rider-contact-settings.ts`, audited with before and after) — the row key
 * is the request field, so the two sides cannot name it differently.
 */
export interface RiderDispatchSettings extends RiderPaySettings {
  /** Metres. `rider.arriveRadiusM`, default 300 — how close "Arrived" may be tapped from. */
  arriveRadiusM: number;
  /** Seconds an offer stays live before it expires. `rider.offerTimeoutSec`, default 45. */
  offerTimeoutSec: number;
  /** Minutes a job may sit with no candidate before the admin alert fires once. `rider.unassignedAlertMin`, default 10. */
  unassignedAlertMin: number;
  /**
   * R7 — how many hexagon rings around a job's pickup cell a rider may be in
   * without being in the zone and still be offered the job (after every rider
   * inside it). `rider.spilloverRings`, default **1**, clamped 0..3; **0 is
   * exactly the old hard edge.** Only read when `RIDER_ZONES_H3` is on. Rings
   * are adjacency, not drive time — see `zone-eligibility.ts`.
   */
  spilloverRings: number;
}

const KEY_PREFIX = 'rider.';

export const RIDER_SETTINGS_DEFAULTS: RiderDispatchSettings = {
  basePay: 2500,
  perKm: 600,
  freeKm: 2,
  waitPerMin: 100,
  freeWaitMin: 10,
  arriveRadiusM: 300,
  offerTimeoutSec: 45,
  unassignedAlertMin: 10,
  spilloverRings: 1,
};

/** The most rings of spillover a setting may ask for — three rings is ~10 km of hexagons at res 7, past which "nearby" stops meaning anything. */
export const MAX_SPILLOVER_RINGS = 3;

function clampRings(rings: number): number {
  return Math.min(MAX_SPILLOVER_RINGS, Math.max(0, Math.trunc(rings)));
}

function numberOr(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

@Injectable()
export class RiderSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * `rider.companyUpiId` — R3's §2.4 "shows company UPI ID + QR". Not a
   * number, so it stays out of `RiderDispatchSettings`'s numeric map:
   * `null` when unset (the default — nothing has been typed into
   * `/admin/settings` yet), which is what tells the app to hide the pay
   * button and say "Ask support how to deposit" instead of rendering a
   * blank or placeholder VPA nobody should pay.
   */
  async getCompanyUpiId(): Promise<string | null> {
    const row = await this.prisma.platformSetting.findUnique({ where: { key: `${KEY_PREFIX}companyUpiId` } });
    const value = row?.value?.trim();
    return value ? value : null;
  }

  /**
   * `rider.supportPhone` — the number the rider app shows on its Help and
   * SOS screens (R4). `null` when nothing is set, and the app then hides
   * the call button rather than dialling a placeholder — the same
   * "absence is not a value" rule as `getCompanyUpiId`.
   */
  async getSupportPhone(): Promise<string | null> {
    const row = await this.prisma.platformSetting.findUnique({ where: { key: `${KEY_PREFIX}supportPhone` } });
    const value = row?.value?.trim();
    return value ? value : null;
  }

  /**
   * `rider.emergencyPhone` — the platform's emergency number, **defaulting
   * to 112** (India's single emergency line). Unlike the support phone it
   * has a real default, because the SOS screen must always have something
   * to dial; an operator only sets it to override that.
   */
  async getEmergencyPhone(): Promise<string> {
    const row = await this.prisma.platformSetting.findUnique({ where: { key: `${KEY_PREFIX}emergencyPhone` } });
    const value = row?.value?.trim();
    return value ? value : DEFAULT_EMERGENCY_PHONE;
  }

  async get(): Promise<RiderDispatchSettings> {
    const rows = await this.prisma.platformSetting.findMany({ where: { key: { startsWith: KEY_PREFIX } } });
    const byKey = new Map(rows.map((r) => [r.key.slice(KEY_PREFIX.length), r.value]));

    return {
      basePay: numberOr(byKey.get('basePay'), RIDER_SETTINGS_DEFAULTS.basePay),
      perKm: numberOr(byKey.get('perKm'), RIDER_SETTINGS_DEFAULTS.perKm),
      freeKm: numberOr(byKey.get('freeKm'), RIDER_SETTINGS_DEFAULTS.freeKm),
      waitPerMin: numberOr(byKey.get('waitPerMin'), RIDER_SETTINGS_DEFAULTS.waitPerMin),
      freeWaitMin: numberOr(byKey.get('freeWaitMin'), RIDER_SETTINGS_DEFAULTS.freeWaitMin),
      arriveRadiusM: numberOr(byKey.get('arriveRadiusM'), RIDER_SETTINGS_DEFAULTS.arriveRadiusM),
      offerTimeoutSec: numberOr(byKey.get('offerTimeoutSec'), RIDER_SETTINGS_DEFAULTS.offerTimeoutSec),
      unassignedAlertMin: numberOr(byKey.get('unassignedAlertMin'), RIDER_SETTINGS_DEFAULTS.unassignedAlertMin),
      spilloverRings: clampRings(numberOr(byKey.get('spilloverRings'), RIDER_SETTINGS_DEFAULTS.spilloverRings)),
    };
  }
}
