import { Global, Module } from '@nestjs/common';
import { HTTP_FETCH, realFetch } from '../providers/http-fetch.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { ProviderKeyCheck } from './provider-key-check.js';
import { ProviderKeyStore } from './provider-key-store.js';
import { ProviderKeysController } from './provider-keys.controller.js';
import { ProviderKeysService } from './provider-keys.service.js';

/** Opening a workspace's provider keys, for every provider client in the api and the engine. */
@Global()
@Module({ providers: [ProviderKeyStore], exports: [ProviderKeyStore] })
export class ProviderKeysCoreModule {}

/** The routes for adding, replacing and removing keys (api only). Valkey is global. */
@Module({
  imports: [WorkspacesModule],
  controllers: [ProviderKeysController],
  providers: [ProviderKeysService, ProviderKeyCheck, { provide: HTTP_FETCH, useValue: realFetch }],
})
export class ProviderKeysModule {}
