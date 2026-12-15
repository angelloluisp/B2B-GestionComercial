import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../modules/auth/infrastructure/guards/jwt-auth.guard.js';
import { isFeatureEnabled } from './feature-flags.js';

/** Banderas de funcionalidades que se activan o apagan por variable de entorno, sin recompilar */
@Controller('features')
@UseGuards(JwtAuthGuard)
export class FeaturesController {
  @Get()
  flags() {
    return {
      bulkProductImport: isFeatureEnabled('FEATURE_BULK_PRODUCT_IMPORT'),
      priceHistory: isFeatureEnabled('FEATURE_PRICE_HISTORY'),
    };
  }
}
