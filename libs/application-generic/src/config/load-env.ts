import { existsSync } from 'node:fs';

// Imported first by every entry point (api, engine, scripts), so settings are in place before anything reads them.
// APP_ENV picks the file, and nothing set means the laptop's .env.local (docs/deploy.md). So all three files can sit
// on one laptop, and production settings are only ever read when someone sets APP_ENV=production.
// Settings PM2 or the shell already give the process win over the file.
export const ENV_FILE_FOR = {
  local: '.env.local',
  dev: '.env.development',
  production: '.env.production',
} as const;

const appEnv = process.env.APP_ENV ?? 'local';
const file = ENV_FILE_FOR[appEnv as keyof typeof ENV_FILE_FOR];
if (!file) throw new Error(`APP_ENV must be local, dev or production, not "${appEnv}".`);
if (existsSync(file)) process.loadEnvFile(file);
