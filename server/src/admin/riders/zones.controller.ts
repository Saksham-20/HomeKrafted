import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireAdminScope } from '../../common/decorators/admin-scope.decorator';
import { RequestUser } from '../../common/types/jwt-payload.type';
import { AdminRiderZonesService } from './zones.service';
import { CreateZoneDto } from './dto/create-zone.dto';
import { UpdateZoneDto } from './dto/update-zone.dto';
import { SetZoneCellsDto } from './dto/set-zone-cells.dto';

/**
 * `/admin/riders/zones` — D5's circles and, since R7, the res-7 H3 cells a zone
 * is painted out of. Part of the `riders` scope, not `catalog` or `settings`,
 * because it is fleet configuration, not merchandising.
 *
 * Static routes (`grid`, `coverage`) are declared **before** every `:id` route, so
 * a path segment named `grid` is never read as a zone id.
 */
@Controller('admin/riders/zones')
@Roles('admin')
@RequireAdminScope('riders')
export class AdminRiderZonesController {
  constructor(private readonly zones: AdminRiderZonesService) {}

  @Get()
  list() {
    return this.zones.list();
  }

  @Get('grid')
  grid() {
    return this.zones.grid();
  }

  @Get('coverage')
  coverage() {
    return this.zones.coverage();
  }

  @Post()
  create(@CurrentUser() admin: RequestUser, @Body() dto: CreateZoneDto) {
    return this.zones.create(admin.userId, dto);
  }

  @Patch(':id')
  update(@CurrentUser() admin: RequestUser, @Param('id') id: string, @Body() dto: UpdateZoneDto) {
    return this.zones.update(admin.userId, id, dto);
  }

  /** A full replacement of the zone's cell set — see `AdminRiderZonesService#setCells`. */
  @Put(':id/cells')
  setCells(@CurrentUser() admin: RequestUser, @Param('id') id: string, @Body() dto: SetZoneCellsDto) {
    return this.zones.setCells(admin.userId, id, dto);
  }
}
