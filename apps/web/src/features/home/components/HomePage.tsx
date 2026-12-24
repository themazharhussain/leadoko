import HeaderAccount from '@leadoko/ui/auth/components/HeaderAccount';
import Container from '@leadoko/ui/components/layout/Container';
import SiteFooter from '@leadoko/ui/components/layout/SiteFooter';
import SiteHeader from '@leadoko/ui/components/layout/SiteHeader';
import KiteStage from '../kite/KiteStage';
import HeroSection from './HeroSection';
import HowItWorks from './HowItWorks';
import LaunchProvider from './launch/LaunchProvider';

/** The marketing home page: open sky, one kite, every section on its line. */
export default function HomePage() {
  return (
    <div className="min-h-dvh bg-sky bg-[linear-gradient(180deg,var(--sky-top)_0,var(--sky)_1100px)] text-[17px] leading-[1.6]">
      <KiteStage>
        <LaunchProvider>
          <SiteHeader showSectionLinks account={<HeaderAccount />} />
          <main>
            <HeroSection />
            {/* biome-ignore lint/correctness/useUniqueElementIds: page anchor, linked from ROUTES.howItWorks. */}
            <Container id="how" className="scroll-mt-6">
              <HowItWorks />
            </Container>
          </main>
          <SiteFooter />
        </LaunchProvider>
      </KiteStage>
    </div>
  );
}
