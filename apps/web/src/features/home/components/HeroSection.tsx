import Container from '@leadoko/ui/components/layout/Container';
import { KITE_ATTR } from '../kite/selectors';
import LaunchDemo from './launch/LaunchDemo';
import LaunchForm from './launch/LaunchForm';

const kiteAttr = (name: string) => ({ [name]: '' });

export default function HeroSection() {
  return (
    <Container
      {...kiteAttr(KITE_ATTR.hero)}
      className="grid gap-8 pt-10 pb-8 min-[860px]:grid-cols-[1.35fr_0.65fr] min-[860px]:pt-[72px] min-[860px]:pb-10"
    >
      <div className="grid min-w-0 content-start gap-7">
        <h1 className="font-extrabold font-heading text-[clamp(40px,7.2vw,104px)] leading-[1.02]">
          Go to bed. Wake up to yeses.
        </h1>
        <p className="max-w-[560px] text-[clamp(18px,1.9vw,21px)] text-muted leading-[1.6]">
          Leadoko finds the right people, emails them every day from your own email accounts, and only bothers you when
          someone says yes.
        </p>

        <LaunchForm />
        <LaunchDemo />
      </div>

      {/* The kite flies here on wide screens; on phones the column is hidden and the line starts at the first section. */}
      <div
        {...kiteAttr(KITE_ATTR.spot)}
        className="relative max-[859px]:invisible max-[859px]:absolute max-[859px]:top-0 max-[859px]:right-0 max-[859px]:h-[150px] max-[859px]:w-[130px] min-[860px]:min-h-[440px]"
      >
        <span {...kiteAttr(KITE_ATTR.via)} className="absolute bottom-[30px] left-1/2 size-px max-[859px]:hidden" />
      </div>
    </Container>
  );
}
