import type { ReactNode } from 'react';
import EmptyState from './EmptyState';

type PageMessageProps = {
  title: string;
  action?: ReactNode;
  children?: ReactNode;
};

/**
 * A whole-page message before a dashboard can open (it could not load, or there is no workspace): centred on the
 * screen, on the same background as the page spinner it replaces.
 */
export default function PageMessage({ title, action, children }: PageMessageProps) {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-4">
      <div className="w-full max-w-[520px]">
        <EmptyState title={title} action={action}>
          {children}
        </EmptyState>
      </div>
    </div>
  );
}
