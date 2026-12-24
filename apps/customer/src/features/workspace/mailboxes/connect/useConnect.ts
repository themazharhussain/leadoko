'use client';

import { useAction } from '@leadoko/ui/hooks/useAction';
import { workspaceKeys } from '../../data/queryKeys';

/** Every way of connecting ends the same: refresh mailboxes and website addresses, say so, close the window. */
export function useConnect<TInput, TResult>(
  run: (input: TInput) => Promise<TResult>,
  options: { success: string | ((result: TResult) => string); failure: string; onDone: () => void }
) {
  return useAction<TInput, TResult>({
    run,
    invalidates: [workspaceKeys.mailboxes(), workspaceKeys.domains()],
    success: options.success,
    failure: options.failure,
    onSuccess: options.onDone,
  });
}
