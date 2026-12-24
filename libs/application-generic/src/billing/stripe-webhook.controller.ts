import { DB, type Db, isUniqueViolation } from '@leadoko/dal/db';
import { InjectQueue } from '@nestjs/bullmq';
import { Controller, Headers, HttpCode, Inject, Logger, Post, type RawBodyRequest, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Queue } from 'bullmq';
import type { FastifyRequest } from 'fastify';
import { Public } from '../auth/public.decorator.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { AppError } from '../errors/error-codes.js';
import { QUEUES } from '../queues/queue-names.js';
import { billingEventJobOptions } from './billing-event-job.js';
import { STRIPE, type StripeClient } from './stripe.client.js';

// Stripe's webhook (docs/billing.md, Webhooks). The signature is checked on the raw body before anything else; the
// event is then recorded by its id and queued, and the answer goes back at once. The worker acts on it, so a slow
// Stripe call or a busy database never makes Stripe give up and resend.
@ApiExcludeController()
@Controller('webhooks')
export class StripeWebhookController {
  private readonly logger = new Logger(StripeWebhookController.name);

  constructor(
    @Inject(STRIPE) private readonly stripe: StripeClient | null,
    @Inject(DB) private readonly db: Db,
    @InjectQueue(QUEUES.BILLING_EVENT) private readonly queue: Queue,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  // Public: Stripe calls it with no session; the signature, checked first, proves it came from Stripe.
  @Public()
  @Post('stripe')
  @HttpCode(200)
  async receive(
    @Req() request: RawBodyRequest<FastifyRequest>,
    @Headers('stripe-signature') signature: string | undefined
  ): Promise<{ received: true }> {
    const secret = this.config.STRIPE_WEBHOOK_SECRET;
    if (!this.stripe || !secret) throw new AppError('NOT_FOUND');
    if (!request.rawBody || !signature) throw new AppError('VALIDATION_FAILED', 'Not a signed Stripe webhook.');
    let event: { id: string; type: string; created: number };
    try {
      event = this.stripe.webhooks.constructEvent(request.rawBody, signature, secret);
    } catch {
      throw new AppError('VALIDATION_FAILED', 'The Stripe signature does not match.');
    }
    if (await this.isNew(event)) {
      await this.queue.add('handle', { eventId: event.id }, billingEventJobOptions(event.id));
      this.logger.log({ eventId: event.id, type: event.type }, 'Stripe event queued');
    }
    return { received: true };
  }

  // Recorded once by its id; Stripe sending it again finds it there and queues nothing more.
  private async isNew(event: { id: string; type: string; created: number }): Promise<boolean> {
    try {
      await this.db.stripeEvent.create({
        data: { id: event.id, type: event.type, createdAt: new Date(event.created * 1000) },
      });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }
}
