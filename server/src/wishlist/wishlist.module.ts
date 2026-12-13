import { Module } from '@nestjs/common';
import { WishlistController } from './wishlist.controller';
import { WishlistService } from './wishlist.service';
import { BackInStockService } from './back-in-stock.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [WishlistController],
  providers: [WishlistService, BackInStockService],
})
export class WishlistModule {}
