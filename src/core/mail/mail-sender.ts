export interface MailMessage {
  to: string | string[];
  /** Remitente propio; si falta, MAIL_FROM. */
  from?: string;
  subject: string;
  html: string;
  text?: string;
}

/** Envío de correo. La implementación concreta se elige en MailModule. */
export interface MailSender {
  send(message: MailMessage): Promise<void>;
}

export const MAIL_SENDER = Symbol('MAIL_SENDER');
