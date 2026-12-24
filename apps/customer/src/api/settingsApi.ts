import { apiRequest } from '@leadoko/ui/utils/apiClient';
import type { Page, PageParams } from '@leadoko/ui/utils/paging';
import type { Business, TeamMember } from '@/types/types';

/** GET /workspaces/current/business: the name and what they sell, which the writing help reads. */
export function getBusiness(): Promise<Business> {
  return apiRequest<Business>('/workspaces/current/business');
}

/** PUT /workspaces/current/business (owner or admin). The name is the workspace name too. */
export function saveBusiness(input: Business): Promise<Business> {
  return apiRequest<Business>('/workspaces/current/business', { method: 'PUT', body: input });
}

/** GET /workspaces/current/members: members by role, then people invited. A team is small, so one page. */
export async function listTeam(_params: PageParams): Promise<Page<TeamMember>> {
  const items = await apiRequest<TeamMember[]>('/workspaces/current/members');
  return { items, nextCursor: null, total: items.length };
}

/** POST /workspaces/current/members: they get a sign-in link into this workspace (owner or admin). */
export function inviteMember(input: {
  email: string;
  role: Exclude<TeamMember['role'], 'owner'>;
}): Promise<TeamMember> {
  return apiRequest<TeamMember>('/workspaces/current/members', { method: 'POST', body: input });
}

/** DELETE a member, or withdraw an invite that has not been opened yet (owner or admin). */
/** POST /workspaces/current/members/:id/owner: an existing member becomes an owner too (owners only). */
export function makeOwner(member: TeamMember): Promise<TeamMember> {
  return apiRequest<TeamMember>(`/workspaces/current/members/${encodeURIComponent(member.id)}/owner`, {
    method: 'POST',
    body: {},
  });
}

export function removeMember(member: TeamMember): Promise<void> {
  const path = member.status === 'invited' ? '/workspaces/current/invites' : '/workspaces/current/members';
  return apiRequest<void>(`${path}/${encodeURIComponent(member.id)}`, { method: 'DELETE' });
}
