import AccountHeader from '@leadoko/ui/auth/components/AccountHeader';
import Container from '@leadoko/ui/components/layout/Container';
import SiteFooter from '@leadoko/ui/components/layout/SiteFooter';
import type { ReactNode } from 'react';
import LegalNav from '@/components/legal/LegalNav';

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh bg-canvas">
      <AccountHeader />
      <Container
        as="main"
        className="grid gap-8 pt-6 pb-16 md:grid-cols-[220px_minmax(0,1fr)] md:gap-16 md:pt-14 md:pb-24"
      >
        <LegalNav />
        {children}
      </Container>
      <SiteFooter />
    </div>
  );
}
