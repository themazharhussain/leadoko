import Avatar from '@leadoko/ui/components/ui/Avatar';
import Button from '@leadoko/ui/components/ui/Button';
import type { TeamMember } from '@/types/types';

export const ROLE_NAMES: Record<TeamMember['role'], string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };

export const ROLE_WORDS: Record<TeamMember['role'], string> = {
  owner: 'Can do everything, including API keys',
  admin: 'Can change campaigns and email accounts',
  member: 'Can read and answer replies',
};

type TeamMemberRowProps = {
  member: TeamMember;
  onMakeOwner?: () => void;
  onRemove?: () => void;
};

/** One person on the team: who they are, their role in words, and what you may do about them. */
export default function TeamMemberRow({ member, onMakeOwner, onRemove }: TeamMemberRowProps) {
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
          <b className="text-sm">{ROLE_NAMES[member.role]}</b>
          <span className="text-[13px] text-muted">
            {member.status === 'invited' ? 'Invited, not opened yet' : ROLE_WORDS[member.role]}
          </span>
        </span>
        {onMakeOwner ? (
          <Button variant="ghost" size="sm" onClick={onMakeOwner}>
            Make owner
          </Button>
        ) : null}
        {onRemove ? (
          <Button variant="ghost" size="sm" onClick={onRemove}>
            Remove
          </Button>
        ) : null}
      </span>
    </li>
  );
}
