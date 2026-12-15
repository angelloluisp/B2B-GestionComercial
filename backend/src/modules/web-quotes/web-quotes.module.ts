import { Module } from '@nestjs/common';
import { MailService } from '../../core/mail/mail.service.js';
import { WebQuotesService } from './application/services/web-quotes.service.js';
import {
  PublicLandingController,
  WebQuotesController,
} from './infrastructure/controllers/web-quotes.controller.js';

@Module({
  controllers: [PublicLandingController, WebQuotesController],
  providers: [WebQuotesService, MailService],
})
export class WebQuotesModule {}
