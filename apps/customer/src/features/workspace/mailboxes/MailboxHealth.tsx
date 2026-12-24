import HealthRing, { HEALTH_FAIR, HEALTH_GOOD } from '@leadoko/ui/components/ui/HealthRing';
import type { Mailbox } from '../data/types';

/** Why warm-up paused, in plain words, by the API's reason. */
const PAUSED_WHY: Record<string, string> = {
  inbox_rate_low:
    'Too many warm-up emails were landing in spam, so we’ve paused it to protect this email account. It starts again slowly once that settles.',
  dns_failing:
    'Its email records (SPF or DMARC) have been failing for 3 days, so we’ve paused it. Fix them under Website addresses and it starts again.',
};

function verdict(mailbox: Mailbox): { title: string; why: string } {
  const { score, health, healthReason, status } = mailbox;
  const gettingReady = status === 'warming' || status === 'testing';
  if (health === 'paused') {
    return {
      title: 'Paused to protect it',
      why: PAUSED_WHY[healthReason ?? ''] ?? 'We’ve paused it for now to protect this email account.',
    };
  }
  if (gettingReady && health === 'slow') {
    return {
      title: `Getting ready, slowed down`,
      why: 'Some warm-up emails are landing in spam, so we’re sending fewer for a while. You don’t need to do anything.',
    };
  }
  if (gettingReady) {
    return {
      title: 'Getting ready',
      why: 'First we check its website address records and that our early warm-up emails reach the inbox. Then it warms up slowly, a little more each day, until it reliably lands in the inbox. Your campaigns only start using it once it is ready. You don’t need to do anything.',
    };
  }
  if (status === 'reconnect') {
    return { title: 'We can’t check it right now', why: 'Sign in again and we’ll check it straight away.' };
  }
  if (score === null || score === undefined) {
    return { title: 'Not enough to tell yet', why: 'We need a few more days of warm-up emails to measure this.' };
  }
  if (score >= HEALTH_GOOD)
    return { title: 'Healthy', why: 'Almost every email from this email account lands in the inbox, not spam.' };
  return {
    title: score >= HEALTH_FAIR ? 'Getting better' : 'Needs a look',
    why: 'Some emails are landing in spam. We’ve slowed it down while it recovers.',
  };
}

/** The big ring and what it means in a few words. */
export default function MailboxHealth({ mailbox }: { mailbox: Mailbox }) {
  const { title, why } = verdict(mailbox);

  return (
    <section className="grid gap-2.5">
      <div className="flex items-center gap-4">
        <HealthRing score={mailbox.score ?? null} size="lg" />
        <div>
          <b className="block font-heading text-[19px] leading-tight tracking-[-0.015em]">{title}</b>
          <p className="mt-1 text-[15px] text-muted">{why}</p>
        </div>
      </div>
    </section>
  );
}
