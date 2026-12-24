'use client';

import { useAction } from '@leadoko/ui/hooks/useAction';
import { firstName } from '@leadoko/ui/utils/format';
import { useState } from 'react';
import { workspaceKeys } from '../data/queryKeys';
import { markHandled, sendReply } from '../data/repliesApi';
import type { Reply } from '../data/types';
import { suggestReply } from '../data/writingApi';

/** The reply being written, "Write it for me", Send, and "I've dealt with this". */
export function useReplyActions(reply: Reply, onDone: () => void) {
  const name = firstName(reply.name);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string>();

  const write = useAction({
    run: () => suggestReply(reply.id),
    invalidates: [],
    success: 'Written for you. Change anything you like.',
    failure: 'Couldn’t write a reply just now.',
    onSuccess: (result) => setBody(result.body),
  });

  const send = useAction({
    run: () => sendReply(reply.id, body.trim()),
    invalidates: [workspaceKeys.replies()],
    success: `Reply sent to ${name}.`,
    failure: 'Couldn’t send your reply.',
    onSuccess: onDone,
  });

  const dealt = useAction({
    run: () => markHandled(reply.id),
    invalidates: [workspaceKeys.replies()],
    success: 'Done. You’ll find them under people you’ve already replied to.',
    failure: 'Couldn’t move that one.',
    onSuccess: onDone,
  });

  return {
    name,
    body,
    error,
    setBody: (next: string) => {
      setBody(next);
      setError(undefined);
    },
    write,
    send: () => {
      if (!body.trim()) setError('Write your reply first, or press Write it for me.');
      else send.mutate();
    },
    sending: send.isPending,
    dealt,
  };
}
