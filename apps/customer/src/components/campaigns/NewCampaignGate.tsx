'use client';

import Button from '@leadoko/ui/components/ui/Button';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useRouter } from 'next/navigation';

/** "New campaign": straight to the first step. */
export default function NewCampaignGate() {
  const router = useRouter();
  return <Button onClick={() => router.push(ROUTES.newCampaign)}>New campaign</Button>;
}
