import { Module } from '@nestjs/common';
import { PriceHistoryController } from './price-history.controller.js';
import { PriceHistoryService } from './price-history.service.js';

@Module({ controllers: [PriceHistoryController], providers: [PriceHistoryService] })
export class PriceHistoryModule {}
