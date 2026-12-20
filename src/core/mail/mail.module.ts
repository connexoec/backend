import { Global, Module } from '@nestjs/common';
import { MAIL_SENDER } from './mail-sender.js';
import { ResendMailSender } from './resend-mail.sender.js';

@Global()
@Module({
  providers: [{ provide: MAIL_SENDER, useClass: ResendMailSender }],
  exports: [MAIL_SENDER],
})
export class MailModule {}
