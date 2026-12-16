import { Logger } from '@nestjs/common';

// Envio de e-mail. Em produção, pelo Brevo (API transacional); sem chave configurada, o
// LogMailer só registra que um e-mail seria enviado (desenvolvimento, testes, piloto antes da conta).
// Nada de dado pessoal no log: nem endereço, nem nome, nem texto.

export interface EmailMessage {
  to: { email: string; name: string };
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}

export const MAILER = Symbol('MAILER');

/** Não envia: guarda os últimos e-mails na memória (para testes) e registra o evento no log. */
export class LogMailer implements Mailer {
  private readonly log = new Logger('LogMailer');
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage) {
    this.sent.push(message);
    if (this.sent.length > 50) this.sent.shift();
    this.log.log(JSON.stringify({ event: 'email_not_sent_no_provider', subject: message.subject }));
  }
}

export interface BrevoConfig {
  apiKey: string;
  fromEmail: string;
  fromName: string;
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const TIMEOUT_MS = 10000;

export class BrevoMailer implements Mailer {
  constructor(
    private readonly config: BrevoConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(message: EmailMessage) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await this.fetchImpl(BREVO_URL, {
        method: 'POST',
        headers: { 'api-key': this.config.apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { email: this.config.fromEmail, name: this.config.fromName },
          to: [{ email: message.to.email, name: message.to.name }],
          subject: message.subject,
          textContent: message.text,
          htmlContent: message.html,
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Brevo recusou o e-mail (HTTP ${res.status}).`);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Brevo quando BREVO_API_KEY e MAIL_FROM_EMAIL existem; senão, LogMailer. */
export function mailerFromEnv(env: Record<string, string | undefined> = process.env): Mailer {
  const apiKey = env.BREVO_API_KEY?.trim();
  const fromEmail = env.MAIL_FROM_EMAIL?.trim();
  if (apiKey && fromEmail) {
    return new BrevoMailer({ apiKey, fromEmail, fromName: env.MAIL_FROM_NAME?.trim() || 'AgroIntegra' });
  }
  if (env.NODE_ENV === 'production') {
    new Logger('Mail').warn('E-mail desligado: configure BREVO_API_KEY e MAIL_FROM_EMAIL.');
  }
  return new LogMailer();
}
