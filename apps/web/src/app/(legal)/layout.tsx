import HeaderAccount from '@leadoko/ui/auth/components/HeaderAccount';
import Container from '@leadoko/ui/components/layout/Container';
import SiteFooter from '@leadoko/ui/components/layout/SiteFooter';
import SiteHeader from '@leadoko/ui/components/layout/SiteHeader';
import type { ReactNode } from 'react';
import LegalNav from '@/features/legal/components/LegalNav';

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-sky">
      <SiteHeader account={<HeaderAccount />} />
      <Container
        as="main"
        className="grid gap-7 pt-9 pb-16 md:grid-cols-[220px_minmax(0,1fr)] md:gap-14 md:pt-16 md:pb-24"
      >
        <LegalNav />
        {children}
      </Container>
      <SiteFooter />
    </div>
  );
}
