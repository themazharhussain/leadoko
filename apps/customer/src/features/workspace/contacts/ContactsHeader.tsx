'use client';

import Button from '@leadoko/ui/components/ui/Button';
import PageTitle from '@leadoko/ui/components/ui/PageTitle';
import Tabs from '@leadoko/ui/components/ui/Tabs';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { formatNumber } from '@leadoko/ui/utils/format';
import { useState } from 'react';
import { useDoNotContactCount } from '../shared/queries';
import AddContactsModal from './AddContactsModal';

/** Title, "Add contacts", and the two tabs: everyone, and do not contact. */
export default function ContactsHeader() {
  const [adding, setAdding] = useState(false);
  const doNotContact = useDoNotContactCount();

  return (
    <>
      <PageTitle title="Contacts" action={<Button onClick={() => setAdding(true)}>Add contacts</Button>}>
        Everyone your campaigns have found, plus anyone you’ve added yourself.
      </PageTitle>
      <Tabs
        label="Contacts"
        items={[
          { href: ROUTES.contacts, label: 'Everyone' },
          {
            href: ROUTES.doNotContact,
            label: 'Do not contact',
            count: doNotContact === undefined ? undefined : formatNumber(doNotContact),
          },
        ]}
      />
      {adding ? <AddContactsModal onClose={() => setAdding(false)} /> : null}
    </>
  );
}
