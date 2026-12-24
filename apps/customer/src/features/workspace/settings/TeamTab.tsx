'use client';

import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Field from '@leadoko/ui/components/ui/Field';
import Input from '@leadoko/ui/components/ui/Input';
import PagedList from '@leadoko/ui/components/ui/PagedList';
import Panel from '@leadoko/ui/components/ui/Panel';
import Select from '@leadoko/ui/components/ui/Select';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { usePagedList } from '@leadoko/ui/hooks/usePagedList';
import { EMAIL_PATTERN } from '@leadoko/ui/utils/validation';
import { type FormEvent, useId, useState } from 'react';
import { workspaceKeys } from '../data/queryKeys';
import { inviteMember, listTeam, makeOwner, removeMember } from '../data/settingsApi';
import type { TeamMember } from '../data/types';
import { useWorkspaceSession } from '../shell/useWorkspaceSession';
import SettingsSection from './SettingsSection';
import TeamMemberRow, { ROLE_NAMES, ROLE_WORDS } from './TeamMemberRow';

type InviteRole = Exclude<TeamMember['role'], 'owner'>;

/** Everyone in the workspace, one row each, then the invite form. */
export default function TeamTab() {
  const list = usePagedList({ queryKey: workspaceKeys.team(), fetchPage: listTeam });
  const { me, role: myRole } = useWorkspaceSession();
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [promoting, setPromoting] = useState<TeamMember | null>(null);
  const remove = useAction({
    run: (member: TeamMember) => removeMember(member),
    invalidates: [workspaceKeys.team()],
    success: (_result, member) => `${member.name || member.email} removed.`,
    failure: 'Couldn’t remove them.',
    onSuccess: () => setRemoving(null),
  });
  const promote = useAction({
    run: (member: TeamMember) => makeOwner(member),
    invalidates: [workspaceKeys.team()],
    success: (_result, member) => `${member.name || member.email} is now an owner.`,
    failure: 'Couldn’t make them an owner.',
    onSuccess: () => setPromoting(null),
  });
  // Owners and admins manage the team (the API checks too). An owner is never removed here, nor are you.
  const canManage = myRole === 'owner' || myRole === 'admin';
  const canRemove = (member: TeamMember) => canManage && member.role !== 'owner' && member.userId !== me?.user.userId;
  // Only an owner makes another owner, and only of someone already on the team.
  const canPromote = (member: TeamMember) =>
    myRole === 'owner' && member.role !== 'owner' && member.status === 'active';

  return (
    <>
      {removing ? (
        <ConfirmPanel
          title={`Remove ${removing.name || removing.email}?`}
          confirmLabel="Yes, remove"
          cancelLabel="No, keep them"
          busy={remove.isPending}
          onConfirm={() => remove.mutate(removing)}
          onCancel={() => setRemoving(null)}
        >
          {removing.status === 'invited'
            ? 'Their invite stops working.'
            : 'They can’t sign in to this workspace any more. What they did stays.'}
        </ConfirmPanel>
      ) : null}
      {promoting ? (
        <ConfirmPanel
          title={`Make ${promoting.name || promoting.email} an owner?`}
          confirmLabel="Yes, make owner"
          cancelLabel="No, keep as is"
          busy={promote.isPending}
          onConfirm={() => promote.mutate(promoting)}
          onCancel={() => setPromoting(null)}
        >
          They can do everything you can, including billing and removing other owners.
        </ConfirmPanel>
      ) : null}
      <PagedList list={list} empty={{ title: 'Just you so far', text: 'Invite someone below.', art: 'team' }}>
        {(members) => (
          <Panel className="overflow-hidden">
            <ul className="m-0 grid list-none p-0">
              {members.map((member) => (
                <TeamMemberRow
                  key={member.id}
                  member={member}
                  onMakeOwner={canPromote(member) ? () => setPromoting(member) : undefined}
                  onRemove={canRemove(member) ? () => setRemoving(member) : undefined}
                />
              ))}
            </ul>
          </Panel>
        )}
      </PagedList>
      <InviteForm />
    </>
  );
}

function InviteForm() {
  const uid = useId();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InviteRole>('member');
  const [error, setError] = useState<string>();

  const invite = useAction({
    run: () => inviteMember({ email: email.trim(), role }),
    invalidates: [workspaceKeys.team()],
    success: (member) => `Invite sent to ${member.email}.`,
    failure: 'Couldn’t send the invite.',
    onSuccess: () => setEmail(''),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('Please type their whole email address.');
      return;
    }
    setError(undefined);
    invite.mutate();
  };

  return (
    <SettingsSection title="Invite someone">
      <form noValidate onSubmit={submit} className="grid gap-3.5">
        <div className="grid gap-3.5 min-[761px]:grid-cols-2">
          <Field htmlFor={`${uid}email`} label="Their email address" error={error}>
            <Input
              id={`${uid}email`}
              type="email"
              value={email}
              invalid={Boolean(error)}
              placeholder="name@yourcompany.com"
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Field htmlFor={`${uid}role`} label="What they can do">
            <Select id={`${uid}role`} value={role} onChange={(event) => setRole(event.target.value as InviteRole)}>
              <option value="member">{`${ROLE_NAMES.member}: ${ROLE_WORDS.member.toLowerCase()}`}</option>
              <option value="admin">{`${ROLE_NAMES.admin}: ${ROLE_WORDS.admin.toLowerCase()}`}</option>
            </Select>
          </Field>
        </div>
        <div>
          <Button type="submit" loading={invite.isPending}>
            Send invite
          </Button>
        </div>
      </form>
    </SettingsSection>
  );
}
