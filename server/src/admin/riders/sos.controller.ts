import { Body, Controller, Get, Header, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireAdminScope } from '../../common/decorators/admin-scope.decorator';
import { RequestUser } from '../../common/types/jwt-payload.type';
import { AdminSosService } from './sos.service';
import { ListSosQueryDto } from './dto/list-sos.query.dto';
import { ResolveSosDto } from './dto/resolve-sos.dto';

/**
 * R4's `/admin/sos` — the rider safety queue. `riders` scope: an admin who
 * can see the fleet can see an alert from it. (Deposits and payouts stay
 * under `finance` — a `riders`-only sub-admin can act on an emergency and
 * cannot move money.)
 */
@Controller('admin/sos')
@Roles('admin')
@RequireAdminScope('riders')
export class AdminSosController {
  constructor(private readonly sos: AdminSosService) {}

  /** `no-store`: each alert carries the rider's name and phone and where they were (R4 round 3). */
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListSosQueryDto) {
    return this.sos.list(query);
  }

  @Post(':id/acknowledge')
  acknowledge(@CurrentUser() admin: RequestUser, @Param('id') id: string) {
    return this.sos.acknowledge(admin.userId, id);
  }

  @Post(':id/resolve')
  resolve(@CurrentUser() admin: RequestUser, @Param('id') id: string, @Body() dto: ResolveSosDto) {
    return this.sos.resolve(admin.userId, id, dto);
  }
}
