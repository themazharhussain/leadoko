export type ProviderName = 'hunter' | 'anthropic' | 'millionverifier';

export type ProviderKey = {
  provider: ProviderName;
  isSet: boolean;
  last4: string | null;
  setBy: string | null;
  setAt: string | null;
};

export type ProviderKeyList = { items: ProviderKey[]; canManage: boolean };
