import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDb } from '@leadoko/dal/db';
import { Redis } from 'ioredis';
import { loadE2eEnv, TEST_DATABASE } from './env.js';

const DAL_DIR = fileURLToPath(new URL('../../../libs/dal/', import.meta.url));

/** Runs once before all end-to-end tests: a fresh test database with every migration, and an empty test Valkey. */
export async function setup(): Promise<void> {
  loadE2eEnv();
  const testUrl = new URL(process.env.DATABASE_URL ?? '');
  // Checked again right before the only destructive step, against the database actually named.
  if (testUrl.pathname !== `/${TEST_DATABASE}`) throw new Error('Refusing to wipe a database that is not the test one');

  // The server's maintenance database, to drop and create the test one.
  const serverUrl = new URL(testUrl);
  serverUrl.pathname = '/postgres';
  const server = createDb({ url: serverUrl.toString(), poolSize: 1 });
  try {
    await server.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${TEST_DATABASE}" WITH (FORCE)`);
    await server.$executeRawUnsafe(`CREATE DATABASE "${TEST_DATABASE}"`);
  } finally {
    await server.$disconnect();
  }
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: DAL_DIR,
    env: { ...process.env, DATABASE_URL: testUrl.toString() },
    stdio: 'ignore',
  });

  const valkey = new Redis(process.env.VALKEY_URL ?? '');
  await valkey.flushdb();
  await valkey.quit();
}
