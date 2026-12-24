import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { mailHostRulesFrom } from '../mailboxes/imap/mail-host-rules.js';
import { loadConfig } from './config.js';

const validEnv = {
  NODE_ENV: 'development',
  APP_ENV: 'local',
  API_PORT: '3003',
  API_URL: 'http://localhost:3003',
  WEB_URL: 'http://localhost:3000',
  CUSTOMER_URL: 'http://localhost:3001',
  ADMIN_URL: 'http://localhost:3002',
  CORS_ORIGINS: 'http://localhost:3000, https://www.example.com',
  LOG_LEVEL: 'info',
  ENGINE_ROLES: 'scheduler,sender,worker',
  ENGINE_NODE_ID: 'engine-1',
  PAID_CALLS_DISABLED: 'false',
  SENDING_DISABLED: 'true',
  DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/leadoko',
  VALKEY_URL: 'redis://localhost:6380/0',
  MAILBOX_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  BETTER_AUTH_SECRET: randomBytes(32).toString('base64'),
  LINK_SIGNING_SECRET: randomBytes(32).toString('base64'),
  BETTER_AUTH_URL: 'http://localhost:3003',
  AUTH_COOKIE_DOMAIN: '',
  SYSTEM_EMAIL_FROM: 'Leadoko <hello@mail.example.com>',
  SYSTEM_EMAIL_PROVIDER: 'log',
  RESEND_API_KEY: '',
  SENDGRID_API_KEY: '',
};

// What a deployed environment looks like: every address https, a real email provider.
const serverEnv = {
  ...validEnv,
  APP_ENV: 'production',
  API_URL: 'https://api.example.com',
  WEB_URL: 'https://www.example.com',
  CUSTOMER_URL: 'https://app.example.com',
  ADMIN_URL: 'https://admin.example.com',
  BETTER_AUTH_URL: 'https://api.example.com',
  CORS_ORIGINS: 'https://www.example.com,https://app.example.com',
  SYSTEM_EMAIL_PROVIDER: 'resend',
  RESEND_API_KEY: 'k',
};

describe('loadConfig', () => {
  it('parses lists, numbers and flags', () => {
    const config = loadConfig(validEnv);

    expect(config.API_PORT).toBe(3003);
    expect(config.CORS_ORIGINS).toEqual(['http://localhost:3000', 'https://www.example.com']);
    expect(config.SENDING_DISABLED).toBe(true);
    expect(config.PAID_CALLS_DISABLED).toBe(false);
  });

  it('lets the engine leave out what only the api reads, and fills those from the addresses', () => {
    const { API_PORT, ADMIN_URL, CORS_ORIGINS, BETTER_AUTH_URL, AUTH_COOKIE_DOMAIN, ENGINE_ROLES, ...engineEnv } =
      validEnv;
    const config = loadConfig(engineEnv);

    expect(config.ADMIN_URL).toBeUndefined();
    expect(config.API_PORT).toBe(3003);
    expect(config.BETTER_AUTH_URL).toBe(validEnv.API_URL);
    expect(config.CORS_ORIGINS).toEqual([validEnv.WEB_URL, validEnv.CUSTOMER_URL]);
    expect(config.ENGINE_ROLES).toEqual(['scheduler', 'sender', 'worker']);
  });

  it('builds the allowed origins from all three web addresses when none are listed', () => {
    const config = loadConfig({ ...validEnv, CORS_ORIGINS: '' });

    expect(config.CORS_ORIGINS).toEqual([validEnv.WEB_URL, validEnv.CUSTOMER_URL, validEnv.ADMIN_URL]);
  });

  it('refuses an encryption key that is not 32 bytes', () => {
    const env = { ...validEnv, MAILBOX_ENCRYPTION_KEY: randomBytes(16).toString('base64') };

    expect(() => loadConfig(env)).toThrow(/MAILBOX_ENCRYPTION_KEY/);
  });

  it('treats an empty line as not set and fills in defaults', () => {
    const config = loadConfig(validEnv);

    expect(config.RESEND_API_KEY).toBeUndefined();
    expect(config.AUTH_COOKIE_DOMAIN).toBeUndefined();

    const { SYSTEM_EMAIL_PROVIDER: _provider, ...withoutProvider } = validEnv;
    expect(loadConfig(withoutProvider).SYSTEM_EMAIL_PROVIDER).toBe('log');
  });

  it('treats an empty tracking address as not set, and still checks one that is set', () => {
    expect(loadConfig({ ...validEnv, TRACKING_BASE_URL: '' }).TRACKING_BASE_URL).toBeUndefined();
    expect(loadConfig({ ...validEnv, TRACKING_BASE_URL: 'https://t.example.com' }).TRACKING_BASE_URL).toBe(
      'https://t.example.com'
    );
    expect(() => loadConfig({ ...validEnv, TRACKING_BASE_URL: 'not a url' })).toThrow(/TRACKING_BASE_URL/);
  });

  it('keeps the API docs off unless switched on, and never allows them in production', () => {
    expect(loadConfig(validEnv).SWAGGER_ENABLED).toBe(false);
    expect(loadConfig(validEnv).SWAGGER_PATH).toBe('docs');
    expect(loadConfig({ ...validEnv, SWAGGER_ENABLED: 'true', SWAGGER_PATH: 'api-docs' }).SWAGGER_PATH).toBe(
      'api-docs'
    );
    expect(() => loadConfig({ ...validEnv, SWAGGER_PATH: '../admin' })).toThrow(/SWAGGER_PATH/);
    expect(() =>
      loadConfig({
        ...validEnv,
        APP_ENV: 'production',
        SYSTEM_EMAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 'k',
        SWAGGER_ENABLED: 'true',
      })
    ).toThrow(/SWAGGER_ENABLED: cannot be true in production/);
  });

  it('refuses a short auth secret', () => {
    expect(() => loadConfig({ ...validEnv, BETTER_AUTH_SECRET: 'too-short' })).toThrow(/BETTER_AUTH_SECRET/);
  });

  it('refuses "log" in production, so sign-in links never end up in logs', () => {
    expect(() => loadConfig({ ...validEnv, APP_ENV: 'production' })).toThrow(/SYSTEM_EMAIL_PROVIDER: cannot be "log"/);
  });

  it('needs the key of whichever provider is switched on, and only that one', () => {
    expect(() => loadConfig({ ...validEnv, SYSTEM_EMAIL_PROVIDER: 'resend' })).toThrow(/RESEND_API_KEY: is required/);
    expect(() => loadConfig({ ...validEnv, SYSTEM_EMAIL_PROVIDER: 'sendgrid' })).toThrow(/SENDGRID_API_KEY/);
    expect(loadConfig({ ...validEnv, SYSTEM_EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_x' }).RESEND_API_KEY).toBe(
      're_x'
    );
  });

  it('refuses an unknown provider', () => {
    expect(() => loadConfig({ ...validEnv, SYSTEM_EMAIL_PROVIDER: 'mailgun' })).toThrow(/SYSTEM_EMAIL_PROVIDER/);
  });

  it('lists every missing variable at once', () => {
    const { DATABASE_URL: _database, VALKEY_URL: _valkey, ...env } = validEnv;

    expect(() => loadConfig(env)).toThrow(/DATABASE_URL[\s\S]*VALKEY_URL/);
  });

  it('loosens mail host checks for the local sandbox only, never in production', () => {
    const sandbox = { ...validEnv, MAIL_ALLOW_PRIVATE_HOSTS: 'true', MAIL_TLS_INSECURE: 'true' };
    const production = { ...serverEnv, MAIL_ALLOW_PRIVATE_HOSTS: 'false', MAIL_TLS_INSECURE: 'false' };

    expect(mailHostRulesFrom(loadConfig(validEnv))).toEqual({ allowPrivateHosts: false, checkCertificates: true });
    expect(mailHostRulesFrom(loadConfig(sandbox))).toEqual({ allowPrivateHosts: true, checkCertificates: false });
    expect(mailHostRulesFrom(loadConfig(production))).toEqual({ allowPrivateHosts: false, checkCertificates: true });
    expect(() => loadConfig({ ...serverEnv, MAIL_ALLOW_PRIVATE_HOSTS: 'true' })).toThrow(/MAIL_ALLOW_PRIVATE_HOSTS/);
    expect(() => loadConfig({ ...serverEnv, MAIL_TLS_INSECURE: 'true' })).toThrow(/MAIL_TLS_INSECURE/);
    expect(() => loadConfig({ ...serverEnv, APP_ENV: 'dev', MAIL_TLS_INSECURE: 'true' })).toThrow(/MAIL_TLS_INSECURE/);
  });
});

describe('secrets and origins', () => {
  it('refuses one value used for both the sign-in secret and the link signing secret', () => {
    const env = { ...validEnv, LINK_SIGNING_SECRET: validEnv.BETTER_AUTH_SECRET };

    expect(() => loadConfig(env)).toThrow(/LINK_SIGNING_SECRET/);
  });

  it('refuses a wildcard origin and an empty entry', () => {
    expect(() => loadConfig({ ...validEnv, CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...validEnv, CORS_ORIGINS: 'https://*.example.com' })).toThrow(/CORS_ORIGINS/);
    expect(() => loadConfig({ ...validEnv, CORS_ORIGINS: 'http://localhost:3000,,' })).toThrow(/CORS_ORIGINS/);
  });

  it('allows http origins only on a laptop', () => {
    const plain = { ...validEnv, CORS_ORIGINS: 'http://app.example.com' };

    expect(() => loadConfig(plain)).not.toThrow();
    expect(() => loadConfig({ ...plain, APP_ENV: 'dev' })).toThrow(/https/);
    expect(() => loadConfig({ ...serverEnv, APP_ENV: 'dev' })).not.toThrow();
  });

  it('wants every public address on https once the app is on a server', () => {
    expect(() => loadConfig(serverEnv)).not.toThrow();
    for (const key of ['API_URL', 'WEB_URL', 'CUSTOMER_URL', 'ADMIN_URL', 'BETTER_AUTH_URL']) {
      expect(() => loadConfig({ ...serverEnv, [key]: 'http://example.com' }), key).toThrow(
        new RegExp(`${key}: must use https`)
      );
    }
  });

  it('lets APP_ENV=dev run on a laptop over plain http, but never with an address that leaves the machine', () => {
    const laptop = { ...validEnv, APP_ENV: 'dev', CORS_ORIGINS: 'http://localhost:3000,http://127.0.0.1:3001' };

    expect(() => loadConfig(laptop)).not.toThrow();
    expect(() => loadConfig({ ...laptop, API_URL: 'http://localhost.example.com' })).toThrow(/API_URL: must use https/);
    expect(() => loadConfig({ ...laptop, CORS_ORIGINS: 'http://10.0.0.5:3000' })).toThrow(/CORS_ORIGINS/);
  });

  it('refuses a secret that is only a padded placeholder', () => {
    expect(() => loadConfig({ ...validEnv, BETTER_AUTH_SECRET: 'a'.repeat(40) })).toThrow(
      /BETTER_AUTH_SECRET.*placeholder/
    );
    expect(() => loadConfig({ ...validEnv, LINK_SIGNING_SECRET: 'ab'.repeat(20) })).toThrow(
      /LINK_SIGNING_SECRET.*placeholder/
    );
  });
});
