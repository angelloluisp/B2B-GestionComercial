import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional } from 'class-validator';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../auth/infrastructure/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/infrastructure/guards/roles.guard.js';
import { Roles } from '../auth/infrastructure/decorators/roles.decorator.js';
import { DashboardService } from './dashboard.service.js';
import { DASHBOARD_PERIODS, type DashboardPeriod } from './dashboard-period.js';

export class DashboardQueryDto {
  @IsOptional()
  @IsIn(DASHBOARD_PERIODS)
  period?: DashboardPeriod;
}

@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('business')
  @Roles(Role.ADMIN, Role.MANAGER)
  business(@Query() query: DashboardQueryDto) {
    return this.dashboardService.getBusinessSummary(query.period ?? 'today');
  }

  @Get('inventory')
  @Roles(Role.ADMIN, Role.MANAGER, Role.WAREHOUSE)
  inventory() {
    return this.dashboardService.getInventorySummary();
  }
}
