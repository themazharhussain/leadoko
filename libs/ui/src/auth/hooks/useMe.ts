'use client';

import { useQuery } from '@tanstack/react-query';
import { getMe, hasSession } from '../services/meApi';

/** Auth's own query keys. Each dashboard has its own query client, so these never mix with theirs. */
export const authKeys = {
  me: () => ['auth', 'me'] as const,
  session: () => ['auth', 'session'] as const,
};

export const useMe = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery({ queryKey: authKeys.me(), queryFn: getMe, enabled });

// One retry: a page waiting on this shows a spinner, and a down API should fall back to "signed out" quickly.
export const useHasSession = () => useQuery({ queryKey: authKeys.session(), queryFn: hasSession, retry: 1 });
