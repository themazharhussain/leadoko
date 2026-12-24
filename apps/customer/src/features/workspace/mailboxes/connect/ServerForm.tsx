'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import { type FormEvent, useId, useState } from 'react';
import { connectServer, detectHost } from '../../data/mailboxesApi';
import type { DetectedHost, ServerConnect } from '../../data/types';
import ModalActions from './ModalActions';
import { NO_AUTOFILL_EMAIL, NO_AUTOFILL_PASSWORD } from './noAutofill';
import ServerSection, { type ServerValues, securityFor } from './ServerSection';
import { useConnect } from './useConnect';

/** Any other provider: email and password. Servers we know fill themselves in; the rest are asked for only then. */
export default function ServerForm({ onDone }: { onDone: () => void }) {
  const uid = useId();
  const [account, setAccount] = useState({ address: '', password: '' });
  const [imap, setImap] = useState<ServerValues>({ host: '', port: '993' });
  const [smtp, setSmtp] = useState<ServerValues>({ host: '', port: '465' });
  const [detected, setDetected] = useState<DetectedHost | null>(null);
  const [showServers, setShowServers] = useState(false);

  const lookUp = async () => {
    if (!account.address.includes('@')) return;
    const host = await detectHost(account.address).catch(() => null);
    setDetected(host);
    // Unknown server: the person has to type its settings, so open them.
    setShowServers(!host?.preset && !host?.settings);
    if (!host?.settings) return;
    setImap({ host: host.settings.imap.host, port: String(host.settings.imap.port) });
    setSmtp({ host: host.settings.smtp.host, port: String(host.settings.smtp.port) });
  };

  const input = (): ServerConnect => ({
    address: account.address.trim(),
    password: account.password,
    ...(detected?.preset && !showServers
      ? { preset: detected.preset }
      : {
          server: {
            imapHost: imap.host.trim(),
            imapPort: Number(imap.port),
            imapSecurity: securityFor(imap.port),
            smtpHost: smtp.host.trim(),
            smtpPort: Number(smtp.port),
            smtpSecurity: securityFor(smtp.port),
          },
        }),
  });

  const connect = useConnect(() => connectServer(input()), {
    success: 'Mailbox added. It starts getting ready now.',
    failure: 'Couldn’t connect this email account.',
    onDone,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    connect.mutate(undefined);
  };

  const elsewhere = detected && detected.provider !== 'other' ? detected.provider : null;
  const known = Boolean(detected?.preset || detected?.settings);

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-[15px] text-muted">Type the address and password you use to sign in to your email.</p>
      <Field htmlFor={`${uid}address`} label="Email address">
        <Input
          id={`${uid}address`}
          type="email"
          required
          {...NO_AUTOFILL_EMAIL}
          placeholder="alex@company.com"
          value={account.address}
          onBlur={lookUp}
          onChange={(e) => setAccount({ ...account, address: e.target.value })}
        />
      </Field>
      <Field htmlFor={`${uid}password`} label="Password">
        <Input
          id={`${uid}password`}
          type="password"
          required
          {...NO_AUTOFILL_PASSWORD}
          placeholder="Your email password"
          value={account.password}
          onChange={(e) => setAccount({ ...account, password: e.target.value })}
        />
      </Field>

      {elsewhere ? (
        <p className="font-bold text-[15px] text-warn">
          This is a {elsewhere === 'google' ? 'Google' : 'Microsoft'} email account. Go back and choose{' '}
          {elsewhere === 'google' ? 'Google' : 'Microsoft'} instead.
        </p>
      ) : null}

      {known && !showServers ? (
        <p className="flex flex-wrap items-center gap-x-2 text-[15px] text-muted">
          <span className="font-bold text-ok">
            Found it{detected?.preset ? `: ${detected.preset}` : ''}. We’ve filled in the rest for you.
          </span>
          <button type="button" onClick={() => setShowServers(true)} className="font-bold text-ink underline">
            Edit
          </button>
        </p>
      ) : null}
      <p className="text-muted text-sm">
        If you sign in with a code on your phone, use an app password from your email provider instead.
      </p>

      {showServers ? (
        <div className="grid gap-3.5">
          <b className="text-[15px] text-muted">Server settings (only if we can’t find them)</b>
          <ServerSection title="Incoming server (IMAP)" value={imap} onChange={setImap} />
          <ServerSection title="Outgoing server (SMTP)" value={smtp} onChange={setSmtp} />
          <span className="text-muted text-sm">
            Security is set to SSL / TLS. Your email provider’s help page lists these if you need them.
          </span>
        </div>
      ) : null}

      <ModalActions note="We check it works before saving.">
        <Button type="submit" loading={connect.isPending} disabled={Boolean(elsewhere)}>
          Connect
        </Button>
      </ModalActions>
    </form>
  );
}
