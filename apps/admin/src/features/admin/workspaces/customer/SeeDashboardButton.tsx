'use client';

import { startSupportSession } from '@leadoko/ui/auth/services/meApi';
import Button from '@leadoko/ui/components/ui/Button';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useAction } from '@leadoko/ui/hooks/useAction';

/** Opens the customer's own dashboard in a new tab, through an audited support session. */
export default function SeeDashboardButton({ workspace }: { workspace: { id: string; name: string } }) {
  // The tab is opened on the click itself, before the request: a tab opened after waiting is blocked as a pop-up.
  const support = useAction({
    run: (tab: Window | null) => startSupportSession(workspace).then(() => tab),
    invalidates: [],
    failure: 'Couldn’t open their dashboard.',
    onSuccess: (tab) => {
      if (tab) tab.location.href = ROUTES.interested;
      else window.location.assign(ROUTES.interested);
    },
  });
  const open = () => {
    const tab = window.open('', '_blank');
    support.mutate(tab, { onError: () => tab?.close() });
  };

  return (
    <Button variant="ghost" size="sm" disabled={support.isPending} onClick={open}>
      {support.isPending ? 'Opening…' : 'See their dashboard'}
    </Button>
  );
}
