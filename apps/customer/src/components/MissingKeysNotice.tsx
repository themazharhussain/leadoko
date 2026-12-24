'use client';

import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import Notice from '@leadoko/ui/components/ui/Notice';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { useProviderKeys } from '@/api/queries';
import type { ProviderName } from '@/types/providerKeyTypes';

const KEY_NAMES: Record<ProviderName, string> = {
  hunter: 'Hunter',
  millionverifier: 'MillionVerifier',
  anthropic: 'Anthropic',
};

/** Says which of the keys a screen needs are not added yet, with a link to where to add them. Nothing when all are set. */
export default function MissingKeysNotice({ needs, reason }: { needs: ProviderName[]; reason: string }) {
  const { data } = useProviderKeys();
  if (!data) return null;
  const missing = needs.filter((provider) => !data.items.some((item) => item.provider === provider && item.isSet));
  if (missing.length === 0) return null;
  const names = listNames(missing.map((provider) => KEY_NAMES[provider]));

  return (
    <Notice
      action={
        <ButtonLink href={ROUTES.apiKeys} size="sm" variant="ghost">
          Add keys
        </ButtonLink>
      }
    >
      <b>
        Add your {names} key{missing.length > 1 ? 's' : ''} first.
      </b>{' '}
      {reason}
    </Notice>
  );
}

/** "Hunter", "Hunter and Anthropic", "Anthropic, Hunter and MillionVerifier". */
function listNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
