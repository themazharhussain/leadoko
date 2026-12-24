'use client';

import { useSignedIn } from '@leadoko/ui/auth/hooks/useSignedIn';
import { activeWorkspaceOf, isStaff } from '@leadoko/ui/auth/services/meApi';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { setActiveWorkspace } from '@leadoko/ui/utils/apiClient';

/** Who is signed in and which workspace this dashboard acts on. Staff with no workspace and no support session go to admin. */
export function useWorkspaceSession() {
  const { me, error } = useSignedIn((person) => (isStaff(person) && !activeWorkspaceOf(person) ? ROUTES.admin : null));
  const workspace = me ? activeWorkspaceOf(me) : null;

  // Set while rendering, not in an effect: the pages below fetch in their own effects, which run first.
  setActiveWorkspace(workspace?.id ?? null);

  // Staff in a support session act with an owner's rights, as the API grants them (workspace.guard.ts), every change
  // audited. Everyone else has the role on their own membership.
  const role = me?.supportSession ? 'owner' : me?.workspaces.find((mine) => mine.id === workspace?.id)?.role;

  return { me, workspace, role, error };
}
