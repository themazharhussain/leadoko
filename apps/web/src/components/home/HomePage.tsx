import AccountHeader from '@leadoko/ui/auth/components/AccountHeader';
import SiteFooter from '@leadoko/ui/components/layout/SiteFooter';
import FeatureBento from './bento/FeatureBento';
import FaqList from './FaqList';
import FinalCta from './FinalCta';
import HowItWorks from './HowItWorks';
import HeroSection from './hero/HeroSection';
import PricingSection from './PricingSection';
import StatsRow from './StatsRow';

/** The marketing home page: a dark hero, then a light page of steps, features, pricing and questions. */
export default function HomePage() {
  return (
    <div className="min-h-dvh bg-canvas text-[17px] leading-[1.6]">
      <AccountHeader overHero />
      <main>
        <HeroSection />
        <StatsRow />
        <HowItWorks />
        <FeatureBento />
        <PricingSection />
        <FaqList />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}
