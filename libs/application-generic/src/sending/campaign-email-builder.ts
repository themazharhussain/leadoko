import { type Campaign, DB, type Db, type Lead, type Mailbox } from '@leadoko/dal/db';
import { Inject, Injectable } from '@nestjs/common';
import { type Wording, wordingFor } from '../campaigns/email-versions.js';
import { type MergeValues, mergeBody, mergeSubject, withOptOutLine } from '../campaigns/merge.js';
import { withOpenPixel } from '../campaigns/open-pixel.js';
import { OpenTrackingService } from '../campaigns/open-tracking.service.js';
import { outboundKey } from '../campaigns/outbound-key.js';
import { addSignature, signatureToAdd } from '../mailboxes/signatures/add-signature.js';
import { connectionKind } from './adapters/adapter.js';
import { CampaignSendsService } from './campaign-sends.service.js';
import type { OutboundEmail, ReplyTo } from './outbound-email.js';

// One campaign step as the email to reserve: the step merged for the lead, the mailbox's signature, the opt-out
// line and header, the open pixel when the campaign counts opens, and for a follow-up the threading ids of the step
// before it (docs/sending.md, Threading a reply).

export type BuildInput = {
  campaign: Campaign;
  step: PrismaJson.CampaignStep;
  // The person's email version (0 = A); each step falls back to A when it has fewer versions.
  version: number;
  lead: Lead;
  mailbox: Pick<Mailbox, 'id' | 'address' | 'displayName' | 'signature' | 'provider' | 'auth'>;
  // -1 for the intro.
  previousStep: number;
  // The `sends` row this email belongs to; the open pixel names it.
  sendId: string;
};

@Injectable()
export class CampaignEmailBuilder {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly sends: CampaignSendsService,
    private readonly opens: OpenTrackingService
  ) {}

  /** The email, or null when a follow-up's parent was never confirmed sent (it cannot thread, so it is not sent). */
  async build(input: BuildInput): Promise<OutboundEmail | null> {
    const { campaign, step, lead, mailbox } = input;
    const values = mergeValues(lead);
    const signature = signatureToAdd(mailbox);
    const wording = wordingFor(step, input.version);
    const merged = mergeBody(wording.body, values);
    const signed = signature ? addSignature(merged, signature) : merged;
    const body = withOptOutLine({ text: signed.text, html: signed.html ?? merged.html });
    // Only a campaign that counts opens carries the pixel; the text part is the same either way.
    const html = campaign.openTracking ? withOpenPixel(body.html, this.opens.urlFor(input.sendId)) : body.html;
    const replyTo = input.previousStep >= 0 ? await this.replyToFor(input) : undefined;
    if (input.previousStep >= 0 && !replyTo) return null;
    return {
      to: lead.email,
      ...(mailbox.displayName ? { fromName: mailbox.displayName } : {}),
      // The intro's subject; a follow-up answers in the thread, so the composer adds "Re:" to the same subject.
      subject: mergeSubject(replyTo ? introSubject(campaign, input.version, wording) : wording.subject, values),
      text: body.text,
      html,
      ...(replyTo ? { replyTo } : {}),
      // Mail apps show their own Unsubscribe button from this; it emails the sender, so no link of ours is in it.
      headers: { 'List-Unsubscribe': `<mailto:${mailbox.address}?subject=unsubscribe>` },
    };
  }

  // The previous step's sent email: its Message-ID (and provider ids) are what the follow-up threads on.
  private async replyToFor(input: BuildInput): Promise<ReplyTo | undefined> {
    const { campaign, lead, mailbox } = input;
    const key = outboundKey({ campaignId: campaign.id, leadId: lead.id, step: input.previousStep });
    const parent = await this.db.outboundEmailRecord.findFirst({
      where: { workspaceId: campaign.workspaceId, key, state: 'sent' },
      select: { messageId: true, providerMessageId: true, threadId: true },
    });
    if (!parent) return undefined;
    const earlier = (
      await this.sends.sentMessageIds({ workspaceId: campaign.workspaceId, campaignId: campaign.id, leadId: lead.id })
    ).filter((id) => id !== parent.messageId);
    const kind = connectionKind(mailbox);
    return {
      parentMessageId: parent.messageId,
      references: earlier,
      ...(kind === 'gmailApi' && parent.threadId ? { gmailThreadId: parent.threadId } : {}),
      ...(kind === 'graph' && parent.providerMessageId ? { graphMessageId: parent.providerMessageId } : {}),
    };
  }
}

export function mergeValues(
  lead: Pick<Lead, 'firstName' | 'lastName' | 'companyName' | 'companyDomain' | 'openingLines'>
): MergeValues {
  return {
    firstName: lead.firstName,
    lastName: lead.lastName,
    company: lead.companyName ?? lead.companyDomain,
    openingLines: lead.openingLines,
  };
}

// A reminder answers in the thread its first email started, so it carries that email's subject in the same version.
function introSubject(campaign: { steps: PrismaJson.CampaignStep[] }, version: number, fallback: Wording): string {
  const intro = campaign.steps[0];
  return intro ? wordingFor(intro, version).subject : fallback.subject;
}
