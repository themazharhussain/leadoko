'use client';

import Button from '@leadoko/ui/components/ui/Button';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import TextArea from '@leadoko/ui/components/ui/TextArea';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';
import Link from 'next/link';
import { useId, useState } from 'react';
import { useBusiness } from '@/api/queries';
import { workspaceKeys } from '@/api/queryKeys';
import { saveBusiness } from '@/api/settingsApi';
import type { Business } from '@/types/types';
import SettingsSection from './SettingsSection';
import SettingsSkeleton from './SettingsSkeleton';

/** What we say about them when we write for them. */
export default function BusinessTab() {
  const query = useBusiness();
  return (
    <QueryState
      query={query}
      loading={
        <SettingsSkeleton blocks={['h-[68px] w-full', 'h-[150px] w-full', 'h-11 w-72 max-w-full', 'h-10 w-20']} />
      }
      failure="We couldn’t load your business details"
    >
      {(business) => <BusinessForm key={business.name} business={business} />}
    </QueryState>
  );
}

function BusinessForm({ business }: { business: Business }) {
  const uid = useId();
  const [draft, setDraft] = useState(business);

  const save = useAction({
    run: () => saveBusiness({ name: draft.name.trim(), sell: draft.sell.trim() }),
    invalidates: [workspaceKeys.settings()],
    success: 'Business details saved.',
    failure: 'Couldn’t save your business details.',
  });

  return (
    <SettingsSection>
      <Field htmlFor={`${uid}name`} label="Business name">
        <Input
          id={`${uid}name`}
          value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </Field>
      <Field
        htmlFor={`${uid}sell`}
        label="What you sell"
        hint="When we write emails or replies for you, we use this. One or two sentences is plenty."
      >
        <TextArea
          id={`${uid}sell`}
          value={draft.sell}
          className="min-h-[100px]"
          onChange={(event) => setDraft({ ...draft, sell: event.target.value })}
        />
      </Field>
      <div className="grid gap-2">
        <span className="font-bold text-[15px]">Your email signature</span>
        <span className="text-muted text-sm">
          Each email account signs with its own. Open{' '}
          <Link href={ROUTES.emailAccounts} className="font-bold text-ink underline underline-offset-4">
            Email accounts
          </Link>
          , pick an account and choose Signature.
        </span>
      </div>
      <div>
        <Button loading={save.isPending} onClick={() => save.mutate()}>
          Save
        </Button>
      </div>
    </SettingsSection>
  );
}
