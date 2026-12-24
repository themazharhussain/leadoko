import { createDb, DB, type Db } from '@leadoko/dal/db';
import { Global, Inject, Injectable, Module, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';

@Injectable()
class DbLifecycle implements OnModuleInit, OnApplicationShutdown {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Prisma connects on the first query; asking now makes a database that cannot be reached stop the boot.
  async onModuleInit(): Promise<void> {
    await this.db.$queryRaw`SELECT 1`;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.db.$disconnect();
  }
}

/**
 * The database client, for every module: inject it with `@Inject(DB) private readonly db: Db`. Tables are made by
 * migrations (libs/dal/prisma/migrations) before a deploy, never on boot, so starting the app never changes a
 * shared database.
 */
@Global()
@Module({
  providers: [
    { provide: DB, inject: [APP_CONFIG], useFactory: (config: AppConfig) => createDb({ url: config.DATABASE_URL }) },
    DbLifecycle,
  ],
  exports: [DB],
})
export class DbModule {}
