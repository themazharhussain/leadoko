import { Public } from '@leadoko/application-generic/auth/public.decorator';
import { refuseOverPublicLimit } from '@leadoko/application-generic/http/public-route-limit';
import { VALKEY } from '@leadoko/application-generic/queues/valkey.module';
import { DB, type Db } from '@leadoko/dal/db';
import { Controller, Get, Inject, Req, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Redis } from 'ioredis';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(VALKEY) private readonly valkey: Redis
  ) {}

  // Public on purpose: uptime checks call it without signing in. It returns status only, never data.
  @Public()
  @Get()
  @ApiOperation({ summary: 'Up and connected to the database (for uptime checks; no sign-in)' })
  @ApiOkResponse({ schema: { type: 'object', properties: { status: { type: 'string', example: 'ok' } } } })
  async check(@Req() request: { ip: string }): Promise<{ status: 'ok' }> {
    await refuseOverPublicLimit(this.valkey, 'health', request.ip);
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException();
    }
    return { status: 'ok' };
  }
}
