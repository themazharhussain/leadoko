import Container from '@leadoko/ui/components/layout/Container';
import CountUp from '@/components/motion/CountUp';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import { STATS } from '@/constants/content';

/** True product facts, counting up as they come into view. */
export default function StatsRow() {
  return (
    <Container className="-mt-16 relative z-10 min-[1000px]:-mt-20">
      <RevealGroup
        stagger={0.08}
        className="grid grid-cols-2 divide-line rounded-3xl border border-line bg-panel py-2 shadow-lift min-[860px]:grid-cols-4 min-[860px]:divide-x"
      >
        {STATS.map((stat) => (
          <RevealItem key={stat.label} className="grid content-start gap-1 px-6 py-5">
            <b className="font-mono font-semibold text-[clamp(32px,4vw,44px)] text-ink leading-none tracking-tight">
              <CountUp value={stat.value} />
            </b>
            <span className="text-muted text-sm leading-snug">{stat.label}</span>
          </RevealItem>
        ))}
      </RevealGroup>
    </Container>
  );
}
