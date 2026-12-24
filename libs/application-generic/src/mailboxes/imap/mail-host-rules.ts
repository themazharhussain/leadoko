import type { AppConfig } from '../../config/config.js';

// Mailbox connections refuse servers on our own machine or network and always check the certificate
// (public-host.ts). The local sandbox (docs/sandbox.md) runs its mail servers on this machine with a self-made
// certificate, so outside production two settings may loosen that. Production ignores both, whatever they say.

export type MailHostRules = { allowPrivateHosts: boolean; checkCertificates: boolean };

export const STRICT_MAIL_HOST_RULES: MailHostRules = { allowPrivateHosts: false, checkCertificates: true };

// Set once at startup by ConfigModule; every connection reads it, so no caller can pass looser rules by mistake.
let current: MailHostRules = STRICT_MAIL_HOST_RULES;

export function mailHostRulesFrom(
  config: Pick<AppConfig, 'APP_ENV' | 'MAIL_ALLOW_PRIVATE_HOSTS' | 'MAIL_TLS_INSECURE'>
): MailHostRules {
  if (config.APP_ENV === 'production') return STRICT_MAIL_HOST_RULES;
  return { allowPrivateHosts: config.MAIL_ALLOW_PRIVATE_HOSTS, checkCertificates: !config.MAIL_TLS_INSECURE };
}

export function useMailHostRules(rules: MailHostRules): void {
  current = rules;
}

export function mailHostRules(): MailHostRules {
  return current;
}
