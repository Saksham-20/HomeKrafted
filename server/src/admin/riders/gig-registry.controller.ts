import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireAdminScope } from '../../common/decorators/admin-scope.decorator';
import { RequestUser } from '../../common/types/jwt-payload.type';
import { AdminGigRegistryService } from './gig-registry.service';
import { GigRegistryQueryDto } from './dto/gig-registry.query.dto';

/**
 * `GET /admin/riders/export/gig-registry` (R4).
 *
 * **Its own controller, registered before `AdminRidersController`.** That
 * controller owns `GET /admin/riders/:id`, and a static route living
 * beside a parameterised one is decided by declaration order — the same
 * reason `zones.controller.ts` is its own file and is listed first in
 * `AdminModule`. Today `:id` (one segment) cannot swallow
 * `export/gig-registry` (two), but a future `:id/:something` could, and
 * the failure would be an admin being told a rider called "export" does
 * not exist.
 */
@Controller('admin/riders/export')
@Roles('admin')
@RequireAdminScope('riders')
export class AdminGigRegistryController {
  constructor(private readonly registry: AdminGigRegistryService) {}

  @Get('gig-registry')
  async download(@CurrentUser() admin: RequestUser, @Query() query: GigRegistryQueryDto, @Res() res: Response) {
    const { filename, csv } = await this.registry.build(admin.userId, query);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    // Personal data (names, dates of birth, phone numbers) — nothing between
    // here and the operator's disk should keep a copy.
    res.setHeader('Cache-Control', 'no-store');
    // No byte-order mark, unlike `/admin/exports`: this file is uploaded to
    // a portal whose importer reads line one as column names, and a BOM
    // would arrive glued to the first of them.
    res.send(csv);
  }
}
