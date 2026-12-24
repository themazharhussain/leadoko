'use client';

import { useSignedIn } from '@leadoko/ui/auth/hooks/useSignedIn';
import { isStaff } from '@leadoko/ui/auth/services/meApi';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { setActiveWorkspace } from '@leadoko/ui/utils/apiClient';

/** Staff only: anyone else goes to the customer dashboard. Admin requests never carry a workspace. */
export function useAdminSession() {
  setActiveWorkspace(null);
  return useSignedIn((person) => (isStaff(person) ? null : ROUTES.interested));
}
