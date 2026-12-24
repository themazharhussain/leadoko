import SMTPConnection from 'nodemailer/lib/smtp-connection';
import { mailHostRules } from '../../mailboxes/imap/mail-host-rules.js';
import type { Security } from '../../mailboxes/imap/mail-servers.js';
import { SMTP_CONNECT_TIMEOUT_MS, SMTP_SOCKET_TIMEOUT_MS } from '../limits.js';

// One SMTP conversation, step by step. We drive nodemailer's connection ourselves (not sendMail) because only
// then do we know which step failed, and that decides whether a failed email may be sent again.

export type SmtpTarget = {
  // The checked public address we connect to (libs/application-generic/src/mailboxes/imap/public-host.ts).
  address: string;
  // The server's name, which its certificate is checked against.
  host: string;
  port: number;
  security: Security;
  // The name we greet the server with (EHLO). The sender's own domain, never our machine's name, which would sit in
  // every email's Received header and be the same for every customer.
  clientName: string;
};

export type SmtpSession = {
  connect(): Promise<void>;
  login(user: string, pass: string): Promise<void>;
  send(
    envelope: { from: string; to: string[] },
    message: Buffer
  ): Promise<{ response: string; serverMessageId?: string }>;
  close(): void;
};

export type OpenSmtpSession = (target: SmtpTarget) => SmtpSession;

export const openNodemailerSession: OpenSmtpSession = (target) => new NodemailerSession(target);

class NodemailerSession implements SmtpSession {
  private readonly connection: SMTPConnection;
  private failure?: Error;
  private rejectPending?: (error: Error) => void;

  constructor(target: SmtpTarget) {
    this.connection = new SMTPConnection({
      host: target.address,
      name: target.clientName,
      servername: target.host,
      port: target.port,
      secure: target.security === 'tls',
      // On a STARTTLS port the upgrade is required: the password and the email are never sent unencrypted.
      requireTLS: target.security === 'starttls',
      tls: { servername: target.host, rejectUnauthorized: mailHostRules().checkCertificates },
      connectionTimeout: SMTP_CONNECT_TIMEOUT_MS,
      greetingTimeout: SMTP_CONNECT_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
      logger: false,
    });
    // The connection reports some failures only as an event; without a listener that would crash the process.
    this.connection.on('error', (error: Error) => {
      this.failure = error;
      this.rejectPending?.(error);
    });
  }

  connect(): Promise<void> {
    return this.step((done) => this.connection.connect((error) => done(error ?? null)));
  }

  login(user: string, pass: string): Promise<void> {
    return this.step((done) => this.connection.login({ user, pass }, (error) => done(error)));
  }

  send(envelope: { from: string; to: string[] }, message: Buffer) {
    return this.step<{ response: string; serverMessageId?: string }>((done) =>
      this.connection.send(envelope, message, (error, info) =>
        done(error, error ? undefined : { response: info.response, serverMessageId: info.serverMessageId })
      )
    );
  }

  close(): void {
    this.connection.close();
  }

  private step<T = void>(run: (done: (error: Error | null, value?: T) => void) => void): Promise<T> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise<T>((resolve, reject) => {
      this.rejectPending = reject;
      run((error, value) => {
        this.rejectPending = undefined;
        if (error) reject(error);
        else resolve(value as T);
      });
    });
  }
}
