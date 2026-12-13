import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RequestUser } from '../common/types/jwt-payload.type';
import { SellerService } from '../seller/seller.service';
import { MakerInvitesService } from './maker-invites.service';

/** "Bring a maker" (2026-12-13): the HomeKrafter's invite link and the makers it brought. */
@Controller('seller/invites')
@Roles('seller')
export class SellerInvitesController {
  constructor(
    private readonly sellerService: SellerService,
    private readonly invites: MakerInvitesService,
  ) {}

  @Get()
  async summary(@CurrentUser() user: RequestUser) {
    const seller = await this.sellerService.resolveSeller(user);
    return this.invites.summary(seller);
  }
}
