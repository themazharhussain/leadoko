import { Module } from '@nestjs/common';
import { AdminLookups } from '../admin/admin-lookups.js';
import { AllowanceModule } from '../allowance/allowance.module.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { EmailOutboxModule } from '../notify/email-outbox.module.js';
import { AuditService } from '../workspaces/audit.service.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { BillingEmailsService } from './billing-emails.service.js';
import { BillingEventsService } from './billing-events.service.js';
import { BillingSyncService } from './billing-sync.service.js';
import { PlansService } from './plans.service.js';
import { createStripeClient, STRIPE } from './stripe.client.js';
import { StripeWebhookController } from './stripe-webhook.controller.js';

const stripeProvider = {
  provide: STRIPE,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig) => createStripeClient(config),
};

/** Billing for the api and the engine (docs/billing.md): the Stripe client, plans, sync and event handling. */
@Module({
  imports: [EmailOutboxModule, AllowanceModule],
  providers: [
    stripeProvider,
    PlansService,
    BillingSyncService,
    BillingEmailsService,
    BillingEventsService,
    AdminLookups,
    AuditService,
  ],
  exports: [STRIPE, PlansService, BillingSyncService, BillingEventsService],
})
export class BillingCoreModule {}

/** The api's billing routes and Stripe's webhook. WorkspacesModule gives the controller its WorkspaceGuard. */
@Module({
  imports: [BillingCoreModule, AllowanceModule, WorkspacesModule],
  controllers: [BillingController, StripeWebhookController],
  providers: [BillingService],
})
export class BillingModule {}
