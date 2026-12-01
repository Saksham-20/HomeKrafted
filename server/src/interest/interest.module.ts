import { Module } from '@nestjs/common';
import { AdminInterestController, InterestController } from './interest.controller';
import { InterestService } from './interest.service';

@Module({
  controllers: [InterestController, AdminInterestController],
  providers: [InterestService],
})
export class InterestModule {}
