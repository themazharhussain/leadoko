import Container from '@leadoko/ui/components/layout/Container';
import CountUp from '@/components/motion/CountUp';
import { RevealGroup, RevealItem } from '@/components/motion/Reveal';
import { STATS } from '@/constants/content';

/** True product facts, counting up as they come into view, in one hairline strip. */
export default function StatsRow() {
  return (
    <Container className="py-12 min-[860px]:py-16">
      <RevealGroup
        stagger={0.08}
        className="grid grid-cols-2 divide-line overflow-hidden rounded-xl border border-line bg-panel min-[860px]:grid-cols-4 min-[860px]:divide-x"
      >
        {STATS.map((stat) => (
          <RevealItem
            key={stat.label}
            className="grid content-start gap-2 border-line px-5 py-5 max-[859px]:odd:border-r max-[859px]:nth-[-n+2]:border-b"
          >
            <b className="font-medium font-mono text-[clamp(28px,3.4vw,38px)] text-ink leading-none tracking-tight">
              <CountUp value={stat.value} />
            </b>
            <span className="text-muted text-[13px] leading-snug">{stat.label}</span>
          </RevealItem>
        ))}
      </RevealGroup>
    </Container>
  );
}
