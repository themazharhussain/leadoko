'use client';

import Field from '@leadoko/ui/components/ui/Field';
import Select from '@leadoko/ui/components/ui/Select';
import { useId } from 'react';
import { getTemplate } from '../../data/templatesApi';
import type { CampaignStep, Template } from '../../data/types';
import { useTemplateChoices } from '../../shared/queries';

type TemplatePickerProps = {
  value: string | null;
  /** The chosen saved email and its emails as the campaign's steps; null when written for this campaign. */
  onChange: (templateId: string | null, steps: CampaignStep[] | null) => void;
};

/**
 * A saved email's emails as campaign steps, every version kept (A is the step, B and C its `versions`), each reminder
 * its wait after the one before. Reminders answer in the thread, so only the first email keeps its subjects.
 */
export function stepsFromTemplate(template: Template): CampaignStep[] {
  let offsetDays = 0;
  return template.emails.map((email, index) => {
    if (index > 0) offsetDays += email.waitDays;
    const wordings = email.versions
      .filter((version) => version.body.trim())
      .map((version) => ({ subject: index === 0 ? version.subject : '', body: version.body }));
    const [first, ...others] = wordings;
    return {
      subject: first?.subject ?? '',
      body: first?.body ?? '',
      offsetDays,
      ...(others.length ? { versions: others } : {}),
    };
  });
}

/** Pick one of the saved emails for this campaign, or keep the one written for it. */
export default function TemplatePicker({ value, onChange }: TemplatePickerProps) {
  const id = useId();
  const templates = useTemplateChoices();

  const choose = async (templateId: string) => {
    if (!templateId) return onChange(null, null);
    onChange(templateId, stepsFromTemplate(await getTemplate(templateId)));
  };

  return (
    <Field
      htmlFor={`${id}emails`}
      label="Emails"
      hint="Pick one of your saved emails. People already emailed carry on with the one they started on."
    >
      <Select id={`${id}emails`} value={value ?? ''} onChange={(event) => void choose(event.target.value)}>
        <option value="">Written for this campaign</option>
        {templates.map((template) => (
          <option key={template.id} value={template.id}>
            {template.name} ({template.emails.length} {template.emails.length === 1 ? 'email' : 'emails'})
          </option>
        ))}
      </Select>
    </Field>
  );
}
