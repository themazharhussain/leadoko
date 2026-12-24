import { z } from 'zod';
import { AppError } from '../../errors/error-codes.js';
import type { MailServer } from '../mailbox.schema.js';
import { PRESETS, type PresetName, SECURITY, type ServerSettings, securityForPort } from './mail-servers.js';
import { IMAP_PORTS, SMTP_PORTS } from './public-host.js';

// Server settings a customer types, from the connect form or an import CSV. Hosts are checked when we connect
// (public-host.ts); here we only check the shape and the ports.

export const customServer = z.object({
  imapHost: z.string().max(253).meta({ example: 'imap.example.com' }),
  imapPort: z.number().int().meta({ example: 993 }),
  imapSecurity: z.enum(SECURITY).optional(),
  smtpHost: z.string().max(253).meta({ example: 'smtp.example.com' }),
  smtpPort: z.number().int().meta({ example: 465 }),
  smtpSecurity: z.enum(SECURITY).optional(),
  // Defaults to the email address; some hosts log in with a plain user name instead.
  username: z.string().max(320).optional(),
  smtpUsername: z.string().max(320).optional(),
});

export type CustomServer = z.infer<typeof customServer>;

const PRESET_NAMES = Object.keys(PRESETS) as [PresetName, ...PresetName[]];
// Gmail has its own app-password connect, so it is not offered as an "other provider".
export const otherPreset = z.enum(PRESET_NAMES).exclude(['gmail']);

/** Typed settings with the ports checked and the usual encryption filled in. */
export function customSettings(server: CustomServer): ServerSettings {
  if (!IMAP_PORTS.has(server.imapPort) || !SMTP_PORTS.has(server.smtpPort)) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Use IMAP port 993 or 143, and SMTP port 465, 587, 25 or 2525. Your provider lists the right ones.'
    );
  }
  return {
    imap: {
      host: server.imapHost.trim().toLowerCase(),
      port: server.imapPort,
      security: server.imapSecurity ?? securityForPort(server.imapPort),
    },
    smtp: {
      host: server.smtpHost.trim().toLowerCase(),
      port: server.smtpPort,
      security: server.smtpSecurity ?? securityForPort(server.smtpPort),
    },
  };
}

/** What is stored on the mailbox, so sending and reading later use exactly what was tested. */
export function toMailServer(
  settings: ServerSettings,
  logins: { username: string; smtpUsername: string },
  preset?: PresetName
): MailServer {
  return {
    imapHost: settings.imap.host,
    imapPort: settings.imap.port,
    imapSecurity: settings.imap.security,
    smtpHost: settings.smtp.host,
    smtpPort: settings.smtp.port,
    smtpSecurity: settings.smtp.security,
    username: logins.username,
    ...(logins.smtpUsername !== logins.username ? { smtpUsername: logins.smtpUsername } : {}),
    ...(preset ? { preset } : {}),
  };
}

export function fromMailServer(server: MailServer): ServerSettings {
  return {
    imap: { host: server.imapHost, port: server.imapPort, security: server.imapSecurity },
    smtp: { host: server.smtpHost, port: server.smtpPort, security: server.smtpSecurity },
  };
}
