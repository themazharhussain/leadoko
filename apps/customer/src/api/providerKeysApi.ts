import { apiRequest } from '@leadoko/ui/utils/apiClient';
import type { ProviderKey, ProviderKeyList, ProviderName } from '@/types/providerKeyTypes';

/** The workspace's own provider keys. The API never sends a key back, only whether it is set and its last 4 characters. */

export const listProviderKeys = () => apiRequest<ProviderKeyList>('/provider-keys');

export const saveProviderKey = (provider: ProviderName, apiKey: string) =>
  apiRequest<ProviderKey>(`/provider-keys/${provider}`, { method: 'PUT', body: { apiKey } });

export const removeProviderKey = (provider: ProviderName) =>
  apiRequest<ProviderKey>(`/provider-keys/${provider}`, { method: 'DELETE' });
