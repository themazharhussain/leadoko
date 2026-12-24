import { Global, Module } from '@nestjs/common';
import { UsageService } from './usage.service.js';

/** The usage ledger (outreach.md §11). Global: every paid provider client writes to it. */
@Global()
@Module({
  providers: [UsageService],
  exports: [UsageService],
})
export class UsageModule {}
