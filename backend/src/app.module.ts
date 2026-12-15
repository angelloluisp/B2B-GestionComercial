import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { HideCostInterceptor } from './core/security/hide-cost.interceptor.js';
import { PrismaExceptionFilter } from './core/filters/prisma-exception.filter.js';
import { HealthController } from './core/health/health.controller.js';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';

import { PrismaModule } from './core/prisma/prisma.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { ProformasModule } from './modules/proformas/proformas.module.js';
import { CustomerModule } from './modules/customers/customers.module.js';
import { ProductsModule } from './modules/products/products.module.js';
import { SuppliersModule } from './modules/suppliers/suppliers.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { SalesModule } from './modules/sales/sales.module.js';
import { DemoProtectionGuard } from './core/guards/demo-protection.guard.js';
import { PromotionsModule } from './modules/promotions/promotions.module.js';
import { ProspectsModule } from './modules/prospects/prospects.module.js';
import { PricingModule } from './core/pricing/pricing.module.js';
import { DashboardModule } from './modules/dashboard/dashboard.module.js';
import { FeaturesController } from './core/features/features.controller.js';
import { PriceHistoryModule } from './modules/price-history/price-history.module.js';
import { WebQuotesModule } from './modules/web-quotes/web-quotes.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60000,
        limit: 100,
      },
    ]),
    PrismaModule,
    AuthModule,
    ProformasModule,
    CustomerModule,
    ProductsModule,
    SuppliersModule,
    UsersModule,
    SalesModule,
    ProspectsModule,
    PromotionsModule,
    PrismaModule,
    PricingModule,
    DashboardModule,
    WebQuotesModule,
    PriceHistoryModule,
  ],
  controllers: [HealthController, FeaturesController],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: HideCostInterceptor },
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: DemoProtectionGuard,
    },
  ],
})
export class AppModule {}
