import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentViewer, CurrentWorkspace, type Viewer } from '../auth/request-context.js';
import { ApiErrors, apiSchema } from '../http/api-docs.js';
import { parseBody } from '../http/parse-body.js';
import { RequireRole, WorkspaceGuard } from '../workspaces/workspace.guard.js';
import type { ActiveWorkspace } from '../workspaces/workspaces.service.js';
import { BillingService } from './billing.service.js';

// The plan, card and invoices of the current workspace (docs/billing.md). Anyone in the workspace sees the plan;
// only an owner pays, changes the plan or card, cancels or reads invoices. Each change goes to Stripe, and the page
// shows it once Stripe's webhook has brought it back.

const planBody = z.object({ lookupKey: z.string().trim().min(1).max(100).meta({ example: 'lo_emails_1000_monthly' }) });
const secretReply = z.object({ clientSecret: z.string() });
// cardCheckSecret: the bank wants to check the card (3D Secure); the app opens the check with Stripe.js.
const chargeReply = z.object({ ok: z.literal(true), cardCheckSecret: z.string().optional() });
const savedAddress = z.object({
  name: z.string(),
  country: z.string(),
  line1: z.string(),
  line2: z.string(),
  city: z.string(),
  state: z.string(),
  postalCode: z.string(),
});
const cardReply = z.object({ clientSecret: z.string(), billingAddress: savedAddress.nullable() });
const invoicesQuery = z.object({
  cursor: z
    .string()
    .regex(/^in_[A-Za-z0-9]+$/)
    .optional(),
});

@ApiTags('Billing')
@ApiCookieAuth()
@ApiSecurity('workspace')
@Controller('billing')
@UseGuards(WorkspaceGuard)
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @ApiOperation({ summary: 'This workspace’s trial or plan, emails used, renewal date and card' })
  @ApiErrors(401, 404)
  view(@CurrentWorkspace() workspace: ActiveWorkspace) {
    return this.billing.view(workspace);
  }

  @Get('plans')
  @ApiOperation({ summary: 'The plans on sale, read from Stripe: emails a month and price' })
  @ApiErrors(401, 503)
  plans() {
    return this.billing.listPlans();
  }

  @Post('checkout')
  @RequireRole('owner')
  @ApiOperation({ summary: 'Start paying for a plan (owner): a Checkout Session for the app’s payment form' })
  @ApiBody({ schema: apiSchema(planBody) })
  @ApiOkResponse({ schema: apiSchema(secretReply) })
  @ApiErrors(400, 401, 403, 404, 409, 503)
  async checkout(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown
  ) {
    const { lookupKey } = parseBody(planBody, body);
    await this.billing.noteRequest(workspace, viewer.userId);
    return this.billing.startCheckout(workspace, { email: viewer.email, name: viewer.name }, lookupKey);
  }

  @Post('card')
  @RequireRole('owner')
  @ApiOperation({ summary: 'Start saving a new card (owner): a setup Checkout Session for the app’s card form' })
  @ApiOkResponse({ schema: apiSchema(cardReply) })
  @ApiErrors(401, 403, 409, 503)
  async card(@CurrentWorkspace() workspace: ActiveWorkspace, @CurrentViewer() viewer: Viewer) {
    await this.billing.noteRequest(workspace, viewer.userId);
    return this.billing.startCardChange(workspace);
  }

  @Post('plan')
  @RequireRole('owner')
  @ApiOperation({
    summary: 'Change plan (owner): bigger now and charged for the rest of the month, smaller next month',
  })
  @ApiBody({ schema: apiSchema(planBody) })
  @ApiOkResponse({ schema: apiSchema(chargeReply) })
  @ApiErrors(400, 401, 402, 403, 404, 409, 503)
  async changePlan(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer,
    @Body() body: unknown
  ): Promise<{ ok: true; cardCheckSecret?: string }> {
    await this.billing.noteRequest(workspace, viewer.userId);
    const outcome = await this.billing.changePlan(workspace, parseBody(planBody, body).lookupKey);
    return { ok: true, ...outcome };
  }

  @Post('pay')
  @RequireRole('owner')
  @ApiOperation({ summary: 'Pay now (owner): charge the unpaid invoice after a failed monthly payment' })
  @ApiOkResponse({ schema: apiSchema(chargeReply) })
  @ApiErrors(401, 402, 403, 409, 503)
  async payNow(
    @CurrentWorkspace() workspace: ActiveWorkspace,
    @CurrentViewer() viewer: Viewer
  ): Promise<{ ok: true; cardCheckSecret?: string }> {
    await this.billing.noteRequest(workspace, viewer.userId);
    return { ok: true, ...(await this.billing.payNow(workspace)) };
  }

  @Post('cancel')
  @RequireRole('owner')
  @ApiOperation({ summary: 'Cancel at the end of the month already paid for (owner)' })
  @ApiErrors(401, 403, 409, 503)
  async cancel(@CurrentWorkspace() workspace: ActiveWorkspace, @CurrentViewer() viewer: Viewer): Promise<{ ok: true }> {
    await this.billing.noteRequest(workspace, viewer.userId);
    await this.billing.cancel(workspace);
    return { ok: true };
  }

  @Post('resume')
  @RequireRole('owner')
  @ApiOperation({ summary: 'Take back a cancellation before the month ends (owner)' })
  @ApiErrors(401, 403, 409, 503)
  async resume(@CurrentWorkspace() workspace: ActiveWorkspace, @CurrentViewer() viewer: Viewer): Promise<{ ok: true }> {
    await this.billing.noteRequest(workspace, viewer.userId);
    await this.billing.resume(workspace);
    return { ok: true };
  }

  @Get('invoices')
  @RequireRole('owner')
  @ApiOperation({ summary: 'Invoices from Stripe, newest first, 12 at a time (owner)' })
  @ApiErrors(400, 401, 403, 503)
  invoices(@CurrentWorkspace() workspace: ActiveWorkspace, @Query() query: unknown) {
    return this.billing.invoices(workspace, parseBody(invoicesQuery, query).cursor);
  }
}
