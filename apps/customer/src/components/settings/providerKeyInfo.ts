import type { ProviderName } from '@/types/providerKeyTypes';

export const PROVIDER_INFO: Record<ProviderName, { title: string; usedFor: string; getKeyUrl: string }> = {
  hunter: {
    title: 'Hunter API key',
    usedFor: 'Finds the people to email at each company.',
    getKeyUrl: 'https://hunter.io/api-keys',
  },
  anthropic: {
    title: 'Anthropic API key (for writing and sorting replies)',
    usedFor: 'Writes campaign drafts and reply help, and sorts replies and bounces.',
    getKeyUrl: 'https://console.anthropic.com/settings/keys',
  },
  millionverifier: {
    title: 'MillionVerifier API key',
    usedFor: 'Checks every address is real before it is emailed.',
    getKeyUrl: 'https://app.millionverifier.com/api',
  },
};

export const PROVIDER_ORDER: ProviderName[] = ['hunter', 'millionverifier', 'anthropic'];
