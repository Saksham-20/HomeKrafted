import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UploadsModule } from '../uploads/uploads.module';
import { OrdersModule } from '../orders/orders.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { NotificationProvidersModule } from '../notifications/providers/providers.module';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { RiderController } from './rider.controller';
import { RiderOnboardingService } from './rider.service';
import { RiderDocumentsController } from './rider-documents.controller';
import { RiderDocumentsService } from './rider-documents.service';
import { RiderEnrolmentController } from './rider-enrolment.controller';
import { RiderEnrolmentService } from './rider-enrolment.service';
import { RiderSettingsService } from './rider-settings.service';
import { RiderDutyController } from './rider-duty.controller';
import { RiderDutyService } from './rider-duty.service';
import { DispatchService } from './dispatch.service';
import { RiderLocationRetentionService } from './location-retention.service';
import { RiderOffersController } from './rider-offers.controller';
import { RiderJobsController } from './rider-jobs.controller';
import { RiderJobsService } from './rider-jobs.service';
import { DeliveryJobsService } from './delivery-jobs.service';
import { DeliveryOrderReconcileService } from './delivery-order-reconcile.service';
import { RiderCashController } from './rider-cash.controller';
import { RiderCashService } from './rider-cash.service';
import { RiderLegalController } from './rider-legal.controller';
import { RiderSosController } from './rider-sos.controller';
import { RiderSosService } from './rider-sos.service';
import { SosNotifierService } from './sos-notifier.service';
import { RiderAccountController } from './rider-account.controller';
import { RiderDeletionService } from './rider-deletion.service';
import { RiderExportService } from './rider-export.service';
import { FcmClient } from './fcm.client';
import { RiderPushService } from './rider-push.service';
import { RiderDeviceController } from './rider-device.controller';
import { RiderDeviceService } from './rider-device.service';

/**
 * R1/R2 — the owner-scoped `/rider/*` API plus `/rider-enrolment`. The
 * inverse of `SellerModule`: every controller here scopes to the
 * caller's own `Rider` row, resolved fresh from the database
 * (`RiderOnboardingService.resolveRider`), never from a client-supplied
 * id. `AdminModule` imports its own `src/admin/riders/*` surface
 * separately — this module owns nothing admin-facing.
 *
 * `DeliveryJobsService` (R2's `createForOrder`) and
 * `DeliveryOrderReconcileService` are **exported**, not only provided:
 * `AdminModule`'s `src/admin/riders/deliveries.*` calls the first for the
 * manual-dispatch route (`POST /admin/deliveries`) and the second for
 * `override-deliver`, the same one-way import shape `SellerModule`
 * exports `SellerListingsService` for `AdminModule` to reuse rather than
 * growing a second writer.
 */
@Module({
  // `AuthModule` for `AuthService.issueSessionForRoleChange` — enrolment
  // mints a fresh token pair the moment `role` changes. R2 adds
  // `UploadsModule` (proof photos, purpose `delivery`), `OrdersModule`
  // (`OrderNotificationsService` — a job's status writes owe the buyer a
  // message, M18) and `NotificationsModule` (the dispatcher's "no
  // candidate" admin alert).
  //
  // R4 adds the two provider modules for `SosNotifierService`: an SOS goes
  // out on email, SMS and WhatsApp *directly*, ignoring preferences, so it
  // needs the raw clients rather than `NotificationsDeliveryService`.
  imports: [
    AuthModule,
    UploadsModule,
    OrdersModule,
    NotificationsModule,
    NotificationProvidersModule,
    WhatsAppModule,
  ],
  controllers: [
    RiderController,
    RiderDocumentsController,
    RiderEnrolmentController,
    RiderDutyController,
    RiderOffersController,
    RiderJobsController,
    // R3 (docs/RIDER-APP.md) — cash & payouts, the rider's own side.
    RiderCashController,
    // R4 — legal versions, SOS, and the rider's data rights (deletion
    // request, export). All `@Roles('rider')` at the class and none of them
    // status-gated: a safety or legal route never says "not approved yet".
    RiderLegalController,
    RiderSosController,
    RiderAccountController,
    // R6a — a rider's push registrations. `@Roles('rider')` at the class, no status check.
    RiderDeviceController,
  ],
  providers: [
    RiderOnboardingService,
    RiderDocumentsService,
    RiderEnrolmentService,
    RiderSettingsService,
    RiderDutyService,
    DispatchService,
    // The 30-day location-ping purge — its own timer, deliberately not part
    // of `DispatchService` (which is off unless RIDER_DISPATCH_ENABLED is on).
    RiderLocationRetentionService,
    RiderJobsService,
    DeliveryJobsService,
    DeliveryOrderReconcileService,
    RiderCashService,
    RiderSosService,
    SosNotifierService,
    RiderDeletionService,
    RiderExportService,
    // R6a — push for riders. `FcmClient` is a class provider on purpose: the e2e suite
    // binds a fake at exactly this seam (`overrideProvider(FcmClient)`), and the real
    // one is a logged stub until `FCM_SERVICE_ACCOUNT_FILE` names a service account.
    FcmClient,
    RiderPushService,
    RiderDeviceService,
  ],
  // `RiderPushService` is exported for `AdminModule`'s `src/admin/riders/deliveries.*`,
  // which tells a rider when an admin hands them a job or takes one away — the same
  // one-way import shape as `DeliveryJobsService` above.
  exports: [DeliveryJobsService, DeliveryOrderReconcileService, RiderPushService],
})
export class RiderModule {}
