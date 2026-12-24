'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Replace the page with `target` as soon as there is one. */
export function useRedirect(target: string | null): void {
  const router = useRouter();

  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);
}
