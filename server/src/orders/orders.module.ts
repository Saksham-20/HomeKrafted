import { Module } from '@nestjs/common';
import { AdminAuditModule } from '../admin/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';
import { WalletModule } from '../wallet/wallet.module';
import { LaundryModule } from '../laundry/laundry.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { SettingsModule } from '../admin/settings.module';
import { OrderNotificationsService } from './order-notifications.service';
import { RazorpayModule } from '../payments/razorpay.module';

@Module({
  // `AdminAuditModule` rather than `AdminModule` — that would be a cycle.
  // `POST /orders/:id/refund` is `@Roles('admin')`, so it owes an audit
  // row like every other admin mutation.
  // `RazorpayModule`, not `PaymentsModule` — that one imports this module,
  // so it cannot be imported back. Return-to-cart asks Razorpay whether a
  // payment is on its way before it cancels anything.
  imports: [
    AdminAuditModule,
    WalletModule,
    IdempotencyModule,
    LaundryModule,
    NotificationsModule,
    SettingsModule,
    RazorpayModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService, OrderNotificationsService],
  // Exported for `PaymentsModule` — the Razorpay webhook transitions a
  // `pending_payment` order to `placed` via `markPaidByRazorpayTx`.
  // `OrderNotificationsService` is exported because the seller portal and
  // the admin panel also move an order between statuses — every path that
  // writes `Order.status` owes the buyer a message, and there is one place
  // that copy lives.
  exports: [OrdersService, OrderNotificationsService],
})
export class OrdersModule {}
