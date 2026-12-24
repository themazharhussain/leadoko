'use client';

import ActionBox from '@leadoko/ui/components/ui/ActionBox';
import Avatar from '@leadoko/ui/components/ui/Avatar';
import Button from '@leadoko/ui/components/ui/Button';
import ConfirmPanel from '@leadoko/ui/components/ui/ConfirmPanel';
import Drawer from '@leadoko/ui/components/ui/Drawer';
import FactList from '@leadoko/ui/components/ui/FactList';
import Notice from '@leadoko/ui/components/ui/Notice';
import { useAction } from '@leadoko/ui/hooks/useAction';
import { formatWhen } from '@leadoko/ui/utils/format';
import { useState } from 'react';
import { blockContactBusiness, removeContact } from '../data/contactsApi';
import { workspaceKeys } from '../data/queryKeys';
import type { Contact } from '../data/types';
import { contactStatus } from './contactWords';

/** One person: where they're up to, and never emailing their business again. */
export default function ContactDrawer({ contact: initial, onClose }: { contact: Contact; onClose: () => void }) {
  const [contact, setContact] = useState(initial);

  const block = useAction({
    run: () => blockContactBusiness(contact),
    invalidates: [workspaceKeys.contacts(), workspaceKeys.doNotContact(), workspaceKeys.campaigns()],
    success: `We won’t email anyone at ${contact.org}.`,
    failure: 'Couldn’t add them to do not contact.',
    onSuccess: () => setContact({ ...contact, doNotContact: true }),
  });
  // Only someone not emailed yet can be removed; anyone emailed stays on record (the API refuses them too).
  const [askingRemove, setAskingRemove] = useState(false);
  const remove = useAction({
    run: () => removeContact(contact),
    invalidates: [workspaceKeys.contacts(), workspaceKeys.campaigns()],
    success: `${contact.name} is removed.`,
    failure: 'Sorry, we couldn’t remove them. Try again.',
    onSuccess: onClose,
  });

  return (
    <Drawer
      title={contact.name}
      subtitle={`${contact.role} at ${contact.org}`}
      leading={<Avatar name={contact.name} />}
      onClose={onClose}
    >
      {contact.doNotContact ? (
        <Notice>
          <b>On your do not contact list.</b> We won’t email anyone at {contact.org}.
        </Notice>
      ) : null}
      <FactList
        facts={[
          { term: 'Email', detail: contact.email },
          { term: 'Business', detail: contact.org },
          { term: 'Campaign', detail: contact.campaign?.name ?? 'Added by you' },
          { term: 'Where they’re up to', detail: contactStatus(contact).label },
          { term: 'Last emailed', detail: contact.lastEmailedAt ? formatWhen(contact.lastEmailedAt) : 'Not yet' },
        ]}
      />
      {contact.doNotContact ? null : (
        <ActionBox
          title={`Never email ${contact.org}`}
          action={
            <Button variant="ghost" size="sm" loading={block.isPending} onClick={() => block.mutate()}>
              Add to do not contact
            </Button>
          }
        >
          Adds {contact.website} to your do not contact list, so nobody there gets an email from any campaign.
        </ActionBox>
      )}
      {contact.state !== 'waiting' ? null : askingRemove ? (
        <ConfirmPanel
          title={`Remove ${contact.name}?`}
          confirmLabel="Yes, remove them"
          busy={remove.isPending}
          onConfirm={() => remove.mutate()}
          onCancel={() => setAskingRemove(false)}
        >
          They come out of your contacts and every campaign before any email goes. You can add them again later.
        </ConfirmPanel>
      ) : (
        <ActionBox
          title={`Remove ${contact.name}`}
          action={
            <Button variant="ghost" size="sm" onClick={() => setAskingRemove(true)}>
              Remove
            </Button>
          }
        >
          Not emailed yet, so you can take them out of your contacts and every campaign.
        </ActionBox>
      )}
    </Drawer>
  );
}
