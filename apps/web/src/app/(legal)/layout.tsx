import AccountHeader from '@leadoko/ui/auth/components/AccountHeader';
import Container from '@leadoko/ui/components/layout/Container';
import SiteFooter from '@leadoko/ui/components/layout/SiteFooter';
import type { ReactNode } from 'react';
import LegalNav from '@/features/legal/components/LegalNav';

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh bg-sky">
      <AccountHeader />
      <Container
        as="main"
        className="grid gap-9 pt-6 pb-16 md:grid-cols-[240px_minmax(0,1fr)] md:gap-20 md:pt-16 md:pb-28"
      >
        <LegalNav />
        {children}
      </Container>
      <SiteFooter />
    </div>
  );
}
