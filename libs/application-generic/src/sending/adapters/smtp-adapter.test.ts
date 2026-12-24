import { recordingContext } from '@leadoko/testing/sending';
import { describe, expect, it } from 'vitest';
import type { MailServer } from '../../mailboxes/mailbox.schema.js';
import { outboundEmailSchema } from '../outbound-email.js';
import { SendFailure } from '../send-errors.js';
import type { SendingMailbox } from './adapter.js';
import { createSmtpAdapter } from './smtp-adapter.js';
import type { SmtpSession, SmtpTarget } from './smtp-session.js';

type Script = { connect?: unknown; login?: unknown; send?: unknown; serverMessageId?: string };

/** An SMTP server in memory: each step succeeds or fails as scripted, and every call is kept. */
function fakeSmtp(scripts: Script[]) {
  const sessions: {
    target: SmtpTarget;
    login?: [string, string];
    envelope?: unknown;
    raw?: string;
    closed: boolean;
  }[] = [];
  const openSession = (target: SmtpTarget): SmtpSession => {
    const script = scripts.shift() ?? {};
    const record: (typeof sessions)[number] = { target, closed: false };
    sessions.push(record);
    const step = (failure: unknown) => (failure ? Promise.reject(failure) : Promise.resolve());
    return {
      connect: () => step(script.connect),
      login: (user, pass) => {
        record.login = [user, pass];
        return step(script.login);
      },
      send: async (envelope, message) => {
        record.envelope = envelope;
        record.raw = message.toString();
        await step(script.send);
        return { response: '250 2.0.0 OK queued as ABC123', serverMessageId: script.serverMessageId };
      },
      close: () => {
        record.closed = true;
      },
    };
  };
  const adapter = createSmtpAdapter({ openSession, lookup: async () => [{ address: '203.0.113.10', family: 4 }] });
  return { adapter, sessions };
}

const zoho: MailServer = {
  imapHost: 'imap.zoho.eu',
  imapPort: 993,
  imapSecurity: 'tls',
  smtpHost: 'smtp.zoho.eu',
  smtpPort: 465,
  smtpSecurity: 'tls',
  username: 'jane@acme.com',
};
const zohoMailbox: SendingMailbox = {
  id: 'm1',
  address: 'jane@acme.com',
  provider: 'imap',
  auth: 'password',
  server: zoho,
};
const gmailMailbox: SendingMailbox = { id: 'm2', address: 'jane@gmail.com', provider: 'google', auth: 'app_password' };
const serverSecret = { kind: 'server_password', imapPassword: 'imap-pass', smtpPassword: 'smtp-pass' } as const;
const email = outboundEmailSchema.parse({ to: 'seed@example.com', subject: 'Lunch', text: 'Free Friday?' });

async function failureOf(promise: Promise<unknown>): Promise<SendFailure> {
  const error = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown
  );
  if (!(error instanceof SendFailure)) throw new Error(`Expected a SendFailure, got ${String(error)}`);
  return error;
}

describe('SMTP adapter', () => {
  it('sends with the stored SMTP settings and login, to one recipient', async () => {
    const { adapter, sessions } = fakeSmtp([{}]);
    const context = recordingContext(zohoMailbox, serverSecret);

    const sent = await adapter.send(context, email, '<mine@acme.com>');

    expect(sent).toEqual({ messageId: '<mine@acme.com>', providerMessageId: '250 2.0.0 OK queued as ABC123' });
    // Greets the server as the sender's own domain, never our machine's name.
    expect(sessions[0]?.target).toEqual({
      address: '203.0.113.10',
      host: 'smtp.zoho.eu',
      port: 465,
      security: 'tls',
      clientName: 'acme.com',
    });
    expect(sessions[0]?.login).toEqual(['jane@acme.com', 'smtp-pass']);
    expect(sessions[0]?.envelope).toEqual({ from: 'jane@acme.com', to: ['seed@example.com'] });
    expect(sessions[0]?.raw).toContain('Message-ID: <mine@acme.com>');
    expect(sessions[0]?.closed).toBe(true);
    expect(context.opened).toBe(1);
  });

  it('sends a Gmail app password mailbox through smtp.gmail.com', async () => {
    const { adapter, sessions } = fakeSmtp([{}]);

    await adapter.send(
      recordingContext(gmailMailbox, { kind: 'app_password', password: 'abcdabcdabcdabcd' }),
      email,
      '<x@gmail.com>'
    );

    expect(sessions[0]?.target.host).toBe('smtp.gmail.com');
    expect(sessions[0]?.login).toEqual(['jane@gmail.com', 'abcdabcdabcdabcd']);
  });

  it('threads a reply with In-Reply-To and References', async () => {
    const { adapter, sessions } = fakeSmtp([{}]);
    const reply = outboundEmailSchema.parse({
      ...email,
      replyTo: { parentMessageId: '<p@example.com>', references: ['<root@example.com>'] },
    });

    await adapter.send(recordingContext(zohoMailbox, serverSecret), reply, '<mine@acme.com>');

    expect(sessions[0]?.raw).toContain('In-Reply-To: <p@example.com>');
    expect(sessions[0]?.raw).toContain('References: <root@example.com> <p@example.com>');
  });

  it('uses the Message-ID a server says it replaced ours with', async () => {
    const { adapter } = fakeSmtp([{ serverMessageId: '<theirs@outlook.com>' }]);

    const sent = await adapter.send(recordingContext(zohoMailbox, serverSecret), email, '<mine@acme.com>');

    expect(sent.messageId).toBe('<theirs@outlook.com>');
  });

  it('falls back to 587 STARTTLS when 465 is blocked, before opening the login', async () => {
    const { adapter, sessions } = fakeSmtp([{ connect: { code: 'ETIMEDOUT' } }, {}]);
    const context = recordingContext(zohoMailbox, serverSecret);

    await adapter.send(context, email, '<mine@acme.com>');

    expect(sessions.map((session) => [session.target.port, session.target.security])).toEqual([
      [465, 'tls'],
      [587, 'starttls'],
    ]);
    expect(sessions[0]?.closed).toBe(true);
    expect(context.opened).toBe(1);
  });

  it('reports a refused connection as not sent, without opening the login', async () => {
    const { adapter } = fakeSmtp([{ connect: { code: 'EDNS' } }]);
    const context = recordingContext(zohoMailbox, serverSecret);

    expect((await failureOf(adapter.send(context, email, '<m@acme.com>'))).kind).toBe('not_sent');
    expect(context.opened).toBe(0);
  });

  it('reports a refused login as an auth failure', async () => {
    const { adapter } = fakeSmtp([
      { login: { code: 'EAUTH', responseCode: 535, response: '535 5.7.8 Bad credentials' } },
    ]);

    const failure = await failureOf(adapter.send(recordingContext(zohoMailbox, serverSecret), email, '<m@acme.com>'));

    expect(failure.kind).toBe('auth_failed');
    expect(failure.serverText).toBe('535 5.7.8 Bad credentials');
  });

  it('reports a timeout while the message streams as ambiguous', async () => {
    const { adapter, sessions } = fakeSmtp([{ send: { code: 'ETIMEDOUT', command: 'CONN' } }]);

    const failure = await failureOf(adapter.send(recordingContext(zohoMailbox, serverSecret), email, '<m@acme.com>'));

    expect(failure.kind).toBe('ambiguous');
    expect(sessions[0]?.closed).toBe(true);
  });

  it('refuses a server that now resolves inside our network, without connecting', async () => {
    const adapter = createSmtpAdapter({
      openSession: () => {
        throw new Error('must not connect');
      },
      lookup: async () => [{ address: '10.0.0.5', family: 4 }],
    });

    const failure = await failureOf(adapter.send(recordingContext(zohoMailbox, serverSecret), email, '<m@acme.com>'));

    expect(failure.kind).toBe('rejected');
  });
});
