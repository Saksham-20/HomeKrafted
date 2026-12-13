import { Module } from '@nestjs/common';
import { SellerModule } from '../seller/seller.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../admin/settings.module';
import { SellerInvitesController } from './invites.controller';
import { MakerInvitesService } from './maker-invites.service';
import { SellerWeeklyEmailService } from './seller-weekly-email.service';

/**
 * "Bring a maker", its rewards and the Monday HomeKrafter email (2026-12-13).
 *
 * Its own module, not `SellerModule`, on purpose: the reward **features**
 * listings, and featuring is admin merchandising that nothing in the
 * HomeKrafter module may touch (`product-tags-admin-only.spec.ts`). The one
 * HomeKrafter route here only reads.
 */
@Module({
  imports: [SellerModule, NotificationsModule, SettingsModule],
  controllers: [SellerInvitesController],
  providers: [MakerInvitesService, SellerWeeklyEmailService],
})
export class MakerInvitesModule {}
