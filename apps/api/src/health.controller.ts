import { Public } from '@leadoko/application-generic/auth/public.decorator';
import { DB, type Db } from '@leadoko/dal/db';
import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db) {}

  // Public on purpose: uptime checks call it without signing in. It returns status only, never data.
  @Public()
  @Get()
  @ApiOperation({ summary: 'Up and connected to the database (for uptime checks; no sign-in)' })
  @ApiOkResponse({ schema: { type: 'object', properties: { status: { type: 'string', example: 'ok' } } } })
  async check(): Promise<{ status: 'ok' }> {
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException();
    }
    return { status: 'ok' };
  }
}
