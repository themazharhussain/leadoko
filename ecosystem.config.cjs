// PM2 processes for one server (docs/deploy.md), run from the repo root after the builds (deploy/deploy.sh does both):
// `pm2 start ecosystem.config.cjs --env production` (or `--env dev`). Each process runs in its own app folder.
// APP_ENV picks the settings file next to this one, loaded by the app itself
// (libs/config/load-env.ts).
// The api runs as one process at launch; a second is added once PM2 cluster mode is checked with ES modules.
// The three web apps run `next start` on their fixed ports; Next.js reads each app's .env.production itself.
const webApp = (name, port) => ({
  name: `leadoko-${name}`,
  cwd: `apps/${name}`,
  script: 'node_modules/next/dist/bin/next',
  args: `start -p ${port}`,
  exec_mode: 'fork',
  env_dev: { NODE_ENV: 'production' },
  env_production: { NODE_ENV: 'production' },
  instances: 1,
  max_memory_restart: '512M',
});

module.exports = {
  apps: [
    webApp('web', 3000),
    webApp('customer', 3001),
    webApp('admin', 3002),
    {
      name: 'leadoko-api',
      cwd: 'apps/api',
      script: 'dist/src/main.js',
      exec_mode: 'fork',
      env_dev: { APP_ENV: 'dev' },
      env_production: { APP_ENV: 'production' },
      instances: 1,
      max_memory_restart: '512M',
    },
    {
      name: 'leadoko-worker',
      cwd: 'apps/worker',
      script: 'dist/main.js',
      exec_mode: 'fork',
      env_dev: { APP_ENV: 'dev' },
      env_production: { APP_ENV: 'production' },
      instances: 1,
      // Long enough to finish an in-flight send and release locks before PM2 force-stops it.
      kill_timeout: 30_000,
      max_memory_restart: '1G',
    },
  ],
};
