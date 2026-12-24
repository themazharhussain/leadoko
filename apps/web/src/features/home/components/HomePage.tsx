import AccountHeader from '@leadoko/ui/auth/components/AccountHeader';
import SiteFooter from '@leadoko/ui/components/layout/SiteFooter';
import KiteStage from '../kite/KiteStage';
import AppShowcase from './AppShowcase';
import FinalCta from './FinalCta';
import HeroSection from './HeroSection';
import HowItWorks from './HowItWorks';
import LaunchProvider from './launch/LaunchProvider';

/** The marketing home page: one night, from the kite going up at dusk to the yeses at dawn. */
export default function HomePage() {
  return (
    <div className="min-h-dvh bg-sky text-[17px] leading-[1.6]">
      <KiteStage>
        <LaunchProvider>
          <AccountHeader overNight />
          <main>
            <HeroSection />
            <AppShowcase />
            <HowItWorks />
            <FinalCta />
          </main>
        </LaunchProvider>
      </KiteStage>
      <SiteFooter />
    </div>
  );
}
