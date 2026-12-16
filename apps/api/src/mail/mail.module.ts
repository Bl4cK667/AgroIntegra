import { Global, Module } from '@nestjs/common';
import { MAILER, mailerFromEnv } from './mail';

// Global: qualquer módulo pode injetar MAILER para mandar e-mail.
@Global()
@Module({ providers: [{ provide: MAILER, useFactory: () => mailerFromEnv() }], exports: [MAILER] })
export class MailModule {}
