import { Module } from '@nestjs/common';
import { UserController } from './infrastructure/controllers/user.controller.js';
import { UsersService } from './application/services/users.service.js';
import { MailService } from '../../core/mail/mail.service.js';

@Module({
    controllers: [UserController],
    providers: [UsersService, MailService],
    exports: [UsersService],
})
export class UsersModule { }