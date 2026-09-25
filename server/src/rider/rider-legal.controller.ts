import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../config/configuration';
import { Roles } from '../common/decorators/roles.decorator';
import { RiderSettingsService } from './rider-settings.service';
import { buildRiderLegal } from './legal-versions';

/**
 * `GET /rider/legal` (R4) — what the rider app needs to show and record
 * consent: the current document versions, where to read them, and the two
 * phone numbers its Help and SOS screens dial.
 *
 * Any `RiderStatus` may call it — the consent screen is the first thing an
 * applicant meets, and the numbers are for a rider in trouble.
 */
@Controller('rider')
@Roles('rider')
export class RiderLegalController {
  constructor(
    private readonly settings: RiderSettingsService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  @Get('legal')
  async legal() {
    const [supportPhone, emergencyPhone] = await Promise.all([
      this.settings.getSupportPhone(),
      this.settings.getEmergencyPhone(),
    ]);
    return buildRiderLegal({ siteUrl: this.config.get('siteUrl', { infer: true }), supportPhone, emergencyPhone });
  }
}
