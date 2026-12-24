import Container from '@leadoko/ui/components/layout/Container';
import { KITE_ATTR } from '../kite/selectors';
import LaunchDemo from './launch/LaunchDemo';
import LaunchForm from './launch/LaunchForm';
import NightSky from './NightSky';

const kiteAttr = (name: string) => ({ [name]: '' });

/** The night the page opens on. It runs up behind the header, and down behind the top of the app preview. */
export default function HeroSection() {
  return (
    <section className="relative -mt-20 pt-20 pb-[190px] min-[860px]:pb-[276px]">
      <NightSky />

      <Container
        {...kiteAttr(KITE_ATTR.hero)}
        data-mode="dark"
        className="grid gap-x-20 gap-y-10 pt-10 text-ink min-[860px]:grid-cols-[1.12fr_0.88fr] min-[860px]:pt-8"
      >
        <div className="grid min-w-0 content-start gap-7 min-[860px]:pt-14">
          <h1 className="font-bold font-heading text-[clamp(42px,5.2vw,72px)] leading-none tracking-[-0.045em]">
            Go to bed. <br />
            Wake up to yeses.
          </h1>
          <p className="max-w-[540px] text-[clamp(18px,1.7vw,20px)] text-muted leading-[1.6]">
            Leadoko finds the right people, emails them every day from your own email accounts, and only bothers you
            when someone says yes.
          </p>
          <LaunchForm />
        </div>

        <div className="relative grid min-w-0 content-start">
          {/* The kite flies here on wide screens. On phones the column starts with the preview. */}
          <div
            {...kiteAttr(KITE_ATTR.spot)}
            className="max-[859px]:invisible max-[859px]:absolute max-[859px]:top-0 max-[859px]:right-0 max-[859px]:size-24 min-[860px]:h-[200px]"
          />
          {/* Its line comes down the gap between the columns, so the people climbing it stay in view. */}
          <span {...kiteAttr(KITE_ATTR.via)} className="absolute top-[240px] -left-10 size-px max-[859px]:hidden" />
          <span {...kiteAttr(KITE_ATTR.via)} className="absolute bottom-0 -left-10 size-px max-[859px]:hidden" />
          <LaunchDemo />
        </div>
      </Container>
    </section>
  );
}
