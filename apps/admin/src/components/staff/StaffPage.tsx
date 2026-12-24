'use client';

import { useMe } from '@leadoko/ui/auth/hooks/useMe';
import Avatar from '@leadoko/ui/components/ui/Avatar';
import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import ListSkeleton from '@leadoko/ui/components/ui/ListSkeleton';
import Panel from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { addStaff, listStaff, removeStaff, type StaffMember } from '@/api/opsApi';
import { adminKeys } from '@/api/queryKeys';
import AdminPageHead from '@/components/layout/AdminPageHead';

// Laid out like the customer design's "Your team" (leadoko-customer.html): the people, then "Invite someone".
// The admin design has no staff page of its own.

/** The super admins: who they are, add one by email, or take the role back. Every change is in the audit log. */
export default function StaffPage() {
  const query = useQuery({ queryKey: adminKeys.staff(), queryFn: listStaff });
  const { data: me } = useMe();
  const [removing, setRemoving] = useState<StaffMember | null>(null);

  const remove = useAction({
    run: (userId: string) => removeStaff(userId),
    invalidates: [adminKeys.staff()],
    success: 'Super admin removed.',
    failure: 'Sorry, we couldn’t remove them. Try again.',
    onSuccess: () => setRemoving(null),
  });

  return (
    <>
      <AdminPageHead group="system">Who can open admin and every workspace.</AdminPageHead>
      {removing ? (
        <ConfirmPanel
          title={`Remove ${removing.email}?`}
          confirmLabel="Yes, remove them"
          busy={remove.isPending}
          onConfirm={() => remove.mutate(removing.userId)}
          onCancel={() => setRemoving(null)}
        >
          They lose admin and are signed out straight away. Their own account and workspace stay.
        </ConfirmPanel>
      ) : null}
      <QueryState query={query} loading={<ListSkeleton />} failure="We couldn’t load the super admins">
        {(staff) => (
          <Panel className="overflow-hidden">
            <ul className="m-0 grid list-none p-0">
              {staff.map((member) => (
                <StaffRow
                  key={member.userId}
                  member={member}
                  onRemove={member.userId === me?.user.userId ? undefined : () => setRemoving(member)}
                />
              ))}
            </ul>
          </Panel>
        )}
      </QueryState>
      <InviteForm />
    </>
  );
}

function StaffRow({ member, onRemove }: { member: StaffMember; onRemove?: () => void }) {
  return (
    <li className="grid min-h-[72px] grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-3.5 border-line border-b px-5 py-3 last:border-b-0 max-[760px]:grid-cols-[minmax(0,1fr)_auto]">
      <span className="max-[760px]:hidden">
        <Avatar name={member.name || member.email} />
      </span>
      <span className="grid min-w-0">
        <b className="truncate">{member.name || member.email}</b>
        {member.name ? <span className="truncate text-muted text-sm">{member.email}</span> : null}
      </span>
      <span className="flex items-center justify-end gap-3 text-right">
        <span className="grid">
          <b className="text-sm">Super admin</b>
          <span className="text-[13px] text-muted">{onRemove ? 'Admin and every workspace' : 'You'}</span>
        </span>
        {onRemove ? (
          <Button variant="ghost" size="sm" onClick={onRemove}>
            Remove
          </Button>
        ) : null}
      </span>
    </li>
  );
}

function InviteForm() {
  const uid = useId();
  const [email, setEmail] = useState('');

  const add = useAction({
    run: (address: string) => addStaff(address),
    invalidates: [adminKeys.staff()],
    success: (result) =>
      result.created ? 'Super admin added. They sign in with the emailed link.' : 'Super admin added.',
    failure: 'Sorry, we couldn’t add them. Try again.',
    onSuccess: () => setEmail(''),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (email.trim()) add.mutate(email.trim());
  };

  return (
    <Panel className="grid gap-3.5 p-[22px] max-[760px]:px-5">
      <h2 className="font-bold font-heading text-[19px]">Invite someone</h2>
      <form noValidate onSubmit={submit} className="grid gap-3.5">
        <Field htmlFor={`${uid}email`} label="Their email address">
          <Input
            id={`${uid}email`}
            type="email"
            value={email}
            placeholder="name@example.com"
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <div>
          <Button type="submit" loading={add.isPending} disabled={!email.trim()}>
            Make super admin
          </Button>
        </div>
      </form>
    </Panel>
  );
}
