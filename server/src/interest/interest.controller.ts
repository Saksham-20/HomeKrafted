import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { RequireAdminScope } from '../common/decorators/admin-scope.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateInterestSignupDto, ListInterestSignupsQueryDto } from './dto/create-interest-signup.dto';
import { InterestService } from './interest.service';

/**
 * The public half: app waitlist, The Salt Magic, Home Services, franchise
 * enquiries. Throttled like its sibling public intakes
 * (`POST /corporate-inquiries`, `POST /seller-applications`).
 */
@Controller('interest-signups')
export class InterestController {
  constructor(private readonly interest: InterestService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  create(@Body() dto: CreateInterestSignupDto) {
    return this.interest.create(dto);
  }
}

/**
 * The admin half, on its own controller so the public route carries no
 * `@Roles`. Under `support`: these are people who asked us something and
 * are waiting to hear back, which is the support desk's job.
 */
@Controller('admin/interest-signups')
@Roles('admin')
@RequireAdminScope('support')
export class AdminInterestController {
  constructor(private readonly interest: InterestService) {}

  @Get()
  list(@Query() query: ListInterestSignupsQueryDto) {
    return this.interest.list(query.topic, query.q);
  }
}
