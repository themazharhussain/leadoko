import type { Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import type { AppConfig } from '../config/config.js';

// An image shown inside the email body, referenced from the HTML as `cid:<cid>`.
export type InlineImage = { cid: string; filename: string; content: Buffer };

export type SystemEmail = { to: string; subject: string; text: string; html: string; images?: InlineImage[] };

/** Our own email to our own users (sign-in links, alerts). Never used for campaign or warm-up email. */
export type SystemMailer = { send(email: SystemEmail): Promise<void> };

// Every provider is reached over SMTP, so adding one is a row here, not new code. The API key is the password.
// Each uses its alternative STARTTLS port, not 587: DigitalOcean blocks 25, 465 and 587 on every droplet.
const SMTP_SERVERS = {
  resend: { host: 'smtp.resend.com', port: 2587, user: 'resend' },
  sendgrid: { host: 'smtp.sendgrid.net', port: 2525, user: 'apikey' },
} as const;

export function createSystemMailer(config: AppConfig, logger: Logger): SystemMailer {
  const provider = config.SYSTEM_EMAIL_PROVIDER;
  // Config refuses "log" in production, so this only ever happens on a laptop or the dev server.
  if (provider === 'log') return logOnlyMailer(logger);

  const server = SMTP_SERVERS[provider];
  const apiKey = provider === 'resend' ? config.RESEND_API_KEY : config.SENDGRID_API_KEY;
  const transport = createTransport({
    host: server.host,
    port: server.port,
    // The connection is upgraded with STARTTLS, which we require so nothing is ever sent in clear.
    requireTLS: true,
    auth: { user: server.user, pass: apiKey },
  });

  return {
    async send({ images = [], ...email }) {
      await transport.sendMail({
        from: config.SYSTEM_EMAIL_FROM,
        replyTo: config.SYSTEM_EMAIL_REPLY_TO,
        ...email,
        // Inline, not attached: the image is drawn in the body and never listed as a file to download.
        attachments: images.map(({ cid, filename, content }) => ({
          cid,
          filename,
          content,
          contentDisposition: 'inline',
        })),
      });
    },
  };
}

function logOnlyMailer(logger: Logger): SystemMailer {
  return {
    async send(email) {
      logger.warn(
        { to: email.to, subject: email.subject, text: email.text },
        'SYSTEM_EMAIL_PROVIDER is "log", so this email was logged, not sent'
      );
    },
  };
}
