'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import Notice from '@leadoko/ui/components/ui/Notice';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import TextArea from '@leadoko/ui/components/ui/TextArea';
import TextButton from '@leadoko/ui/components/ui/TextButton';
import VoiceInput from '@leadoko/ui/components/ui/VoiceInput';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useId, useState } from 'react';
import SettingsSection from '@/components/settings/SettingsSection';
import type { CampaignDraft, CampaignDraftPlan } from '@/types/types';

type PlanStepProps = {
  plan: CampaignDraftPlan;
  onChange: (patch: Partial<CampaignDraft>) => void;
  refine: { busy: boolean; run: (words: string) => void };
  onBack: () => void;
  onNext: () => void;
};

/** Step 2 of 3: the campaign Leadoko set up, every field editable, and a line to ask for changes. */
export default function PlanStep({ plan, onChange, refine, onBack, onNext }: PlanStepProps) {
  const id = useId();
  const [words, setWords] = useState('');
  // The count is for who the plan described when it was made; once they change who or where, it is out of date
  // until "Update my campaign" counts again.
  const [changedWho, setChangedWho] = useState(false);
  const estimate = changedWho ? null : plan.estimate;
  const nobody = estimate === 0;
  const field = (name: keyof CampaignDraft, label: string, placeholder?: string) => (
    <Field htmlFor={`${id}${name}`} label={label}>
      <Input
        id={`${id}${name}`}
        value={plan[name]}
        placeholder={placeholder}
        onChange={(event) => {
          if (name === 'business' || name === 'place' || name === 'who') setChangedWho(true);
          onChange({ [name]: event.target.value });
        }}
      />
    </Field>
  );

  return (
    <>
      <PageTitle step="Step 2 of 3" title="Here’s your campaign">
        We’ve set it up from what you told us. Change anything you like.
      </PageTitle>
      <SettingsSection>
        {field('name', 'Campaign name')}
        <div className="grid gap-3.5 min-[761px]:grid-cols-2">
          {field('business', 'Kind of business')}
          {field('place', 'Where')}
        </div>
        <div className="grid gap-3.5 min-[761px]:grid-cols-2">
          {field('who', 'Who we’ll email')}
          {field('offer', 'What you’re offering', 'For example, a free sample box')}
        </div>
        {estimate === null ? null : nobody ? (
          <Notice>
            <b>We couldn’t find any businesses like this.</b> Try a wider kind of business (for example, cafés rather
            than one company by name) or a bigger area, then press Update my campaign below.
          </Notice>
        ) : (
          <Notice tone="good">
            Our search matched about <b>{formatNumber(estimate)} businesses</b>
            {plan.widened ? ', after widening it to find more' : ''}. We’ll check each one and only email the ones that
            fit.
          </Notice>
        )}
        {changedWho ? null : <Searched searched={plan.searched} />}
      </SettingsSection>
      <SettingsSection title="Your first email">
        <Field htmlFor={`${id}subject`} label="Subject">
          <Input
            id={`${id}subject`}
            value={plan.subject}
            onChange={(event) => onChange({ subject: event.target.value })}
          />
        </Field>
        <Field
          htmlFor={`${id}body`}
          label="Message"
          hint="{{firstName}} and {{company}} fill in for each person. We’ve also written three short, friendly reminders for people who don’t reply."
        >
          <TextArea
            id={`${id}body`}
            value={plan.body}
            className="min-h-[200px]"
            onChange={(event) => onChange({ body: event.target.value })}
          />
        </Field>
      </SettingsSection>
      <div className="grid gap-3 rounded-xl bg-welcome p-[22px]">
        <label htmlFor={`${id}refine`} className="font-bold text-[15px]">
          Want to change something? Just say it.
        </label>
        <VoiceInput
          id={`${id}refine`}
          statusId={`${id}refineStatus`}
          value={words}
          onValueChange={setWords}
          placeholder="For example: call it Toronto salons, and make the email shorter"
        />
        <div>
          <Button
            variant="ghost"
            size="sm"
            disabled={!words.trim()}
            loading={refine.busy}
            onClick={() => {
              refine.run(words.trim());
              setWords('');
              setChangedWho(false);
            }}
          >
            Update my campaign
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button onClick={onNext} disabled={nobody}>
          Next
        </Button>
        {nobody ? (
          <TextButton onClick={onNext} className="self-center text-[15px]">
            I’ll add my own contacts
          </TextButton>
        ) : null}
      </div>
    </>
  );
}

/** What the count really searched for, so a plan that misread them is plain to see: "Searched: Dentists · London". */
function Searched({ searched }: { searched: CampaignDraftPlan['searched'] }) {
  const kinds = [...searched.industries, ...searched.keywords];
  if (!kinds.length) return null;
  const places = searched.places.length ? ` · ${searched.places.join(', ')}` : '';
  return (
    <p className="-mt-2 text-muted text-sm">
      Searched: {kinds.join(', ')}
      {places}
    </p>
  );
}
