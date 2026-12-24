'use client';

import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../utils/apiClient';
import { showToast } from '../utils/toast';

type ActionOptions<TInput, TResult> = {
  run: (input: TInput) => Promise<TResult>;
  /** Data to refetch afterwards. */
  invalidates: QueryKey[];
  /** Toast on success; omit for quiet actions. */
  success?: string | ((result: TResult, input: TInput) => string);
  /** Names the action in the fallback error ("Couldn’t pause the campaign."). */
  failure: string;
  onSuccess?: (result: TResult, input: TInput) => void;
  /** Runs after the error toast, e.g. to reload what the failure changed. */
  onError?: (error: unknown) => void;
};

/**
 * Every mutation goes through here: success toast + refetch, or an
 * error toast with the API's own message. On failure the caller's UI (an open
 * modal, typed values) is left exactly as it was.
 */
export function useAction<TInput = void, TResult = void>(options: ActionOptions<TInput, TResult>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: options.run,
    onSuccess: async (result, input) => {
      await Promise.all(options.invalidates.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

      const message = typeof options.success === 'function' ? options.success(result, input) : options.success;
      if (message) showToast(message, 'success');
      options.onSuccess?.(result, input);
    },
    onError: (error) => {
      showToast(errorMessage(error, options.failure), 'error');
      options.onError?.(error);
    },
  });
}
