import { Module } from '@nestjs/common';
import { PaymentInFlightService } from './payment-in-flight.service';
import { RazorpayClient } from './razorpay.client';

/**
 * The Razorpay client and the "is a payment on its way" guard, on their
 * own so both `PaymentsModule` and `OrdersModule` can import them.
 *
 * `PaymentsModule` imports `OrdersModule` (the webhook places the order),
 * so `OrdersModule` cannot import `PaymentsModule` back for the one thing
 * it needs from it. Neither service here depends on either module.
 */
@Module({
  providers: [RazorpayClient, PaymentInFlightService],
  exports: [RazorpayClient, PaymentInFlightService],
})
export class RazorpayModule {}
