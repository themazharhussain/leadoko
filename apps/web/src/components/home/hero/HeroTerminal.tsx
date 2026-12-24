import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { SAFE_DAILY_PER_MAILBOX } from '@leadoko/ui/constants/sending';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import { EXAMPLE_REPLIES, LIMITS } from '@/constants/content';
import Terminal, { TerminalField, TerminalLine } from '../Terminal';

const REPLY = EXAMPLE_REPLIES[0];

/** The hero's panel: a campaign brief turning into people, a sending schedule, and an interested reply. */
export default function HeroTerminal() {
  return (
    <Terminal title="example campaign" className="w-full shadow-lift">
      <RevealGroup onMount stagger={0.18} delay={0.5} className="grid gap-1">
        <RevealItem>
          <TerminalLine mark="$" dim>
            brief
          </TerminalLine>
          <TerminalField name="who">Independent gyms in Denver</TerminalField>
        </RevealItem>
        <RevealItem className="mt-3">
          <TerminalLine mark="→" dim>
            finding people
          </TerminalLine>
          <TerminalField name="companies">48 found</TerminalField>
          <TerminalField name="people">
            61 found, <span className="text-ok-ink">emails verified</span>
          </TerminalField>
        </RevealItem>
        <RevealItem className="mt-3">
          <TerminalLine mark="→" dim>
            schedule
          </TerminalLine>
          <TerminalField name="hours">
            {LIMITS.hoursStart} to {LIMITS.hoursEnd}, weekdays
          </TerminalField>
          <TerminalField name="per inbox">up to {LIMITS.newPeoplePerDay} new people a day</TerminalField>
          <TerminalField name="follow-ups">{LIMITS.followUpDays.map((day) => `day ${day}`).join(', ')}</TerminalField>
          <TerminalField name="daily limit">{SAFE_DAILY_PER_MAILBOX} emails each inbox</TerminalField>
        </RevealItem>
        <RevealItem className="mt-3">
          <TerminalLine mark="←" dim>
            reply
          </TerminalLine>
          <div className="mt-1 ml-[22px] grid gap-1.5 rounded-md border border-brand/30 bg-brand-soft p-3 font-body text-sm leading-snug">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="font-medium">
                {REPLY.name} <span className="font-normal text-muted">· {REPLY.org}</span>
              </b>
              <StatusTag tone="hot">Interested</StatusTag>
            </div>
            <p className="text-muted">{REPLY.text}</p>
          </div>
        </RevealItem>
      </RevealGroup>
    </Terminal>
  );
}
