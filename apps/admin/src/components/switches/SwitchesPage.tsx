'use client';

import ListSkeleton from '@leadoko/ui/components/ui/ListSkeleton';
import Notice from '@leadoko/ui/components/ui/Notice';
import Panel from '@leadoko/ui/components/ui/Panel';
import QueryState from '@leadoko/ui/components/ui/QueryState';
import Switch from '@leadoko/ui/components/ui/Switch';
import { useQuery } from '@tanstack/react-query';
import { listControls } from '@/api/opsApi';
import { adminKeys } from '@/api/queryKeys';
import AdminPageHead from '@/components/layout/AdminPageHead';

/** The emergency switches as the engine booted with them. They live in the server settings, so this is read only. */
export default function SwitchesPage() {
  const query = useQuery({ queryKey: adminKeys.controls(), queryFn: listControls });

  return (
    <>
      <AdminPageHead group="system">
        The big switches, as the api booted with them. They are server settings, so they are changed in .env on the
        server and the engine is restarted; nothing here can flip one.
      </AdminPageHead>
      <Notice tone="quiet">
        To change a switch, edit it in the server settings and restart the engine. The row here updates once the api
        restarts too.
      </Notice>
      <QueryState query={query} loading={<ListSkeleton />} failure="We couldn’t load the switches">
        {(controls) => (
          <Panel className="grid gap-3 p-5">
            {controls.map((control) => (
              <Switch
                key={control.key}
                title={control.title}
                note={`${control.what} (${control.key})`}
                checked={control.on}
                disabled
                onChange={() => undefined}
              />
            ))}
          </Panel>
        )}
      </QueryState>
    </>
  );
}
