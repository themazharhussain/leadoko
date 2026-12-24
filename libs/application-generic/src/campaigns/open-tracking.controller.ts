import { Controller, Get, Inject, Param, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Redis } from 'ioredis';
import { isOverLimit } from '../auth/link-rate-limit.js';
import { Public } from '../auth/public.decorator.js';
import { VALKEY } from '../queues/valkey.module.js';
import { OPEN_PIXEL_MAX_PER_WINDOW, OPEN_PIXEL_WINDOW_SECONDS } from '../sending/limits.js';
import { OPEN_PIXEL_GIF } from './open-pixel.js';
import { OpenTrackingService } from './open-tracking.service.js';

// The open pixel (docs/campaigns.md, Open tracking; CLAUDE.md, Public routes). Every answer is the same tiny gif
// with the same headers, whatever the ticket, so the address reveals nothing about what it is or whether it counted.

@ApiTags('Public')
@Controller('t')
export class OpenTrackingController {
  constructor(
    private readonly opens: OpenTrackingService,
    @Inject(VALKEY) private readonly valkey: Redis
  ) {}

  // Public: a mail client loading an image has no session; the signed ticket is the only thing that identifies the send.
  @Public()
  @Get('o/:ticket')
  @ApiOperation({ summary: 'The open pixel: a 1x1 gif that counts an open of one campaign email' })
  async pixel(
    @Param('ticket') ticket: string,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply
  ): Promise<void> {
    // Over the limit the gif is still answered, so a flood learns nothing; only the count is skipped.
    // request.ip is the address our own proxy saw (trustProxy in app-setup), so a forged header cannot dodge it.
    const over = await isOverLimit(
      this.valkey,
      `open:ip:${request.ip}`,
      OPEN_PIXEL_MAX_PER_WINDOW,
      OPEN_PIXEL_WINDOW_SECONDS
    );
    if (!over) await this.opens.record(ticket);
    reply
      .header('content-type', 'image/gif')
      .header('content-length', String(OPEN_PIXEL_GIF.length))
      .header('cache-control', 'no-store, no-cache, max-age=0, must-revalidate')
      .header('pragma', 'no-cache')
      .header('expires', '0')
      .send(OPEN_PIXEL_GIF);
  }
}
