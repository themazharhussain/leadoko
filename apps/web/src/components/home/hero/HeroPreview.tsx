'use client';

import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import type { ReactNode } from 'react';
import CampaignPreview from '@/components/home/launch/CampaignPreview';
import LaunchForm from '@/components/home/launch/LaunchForm';
import { useLaunch } from '@/components/home/launch/LaunchProvider';
import Float from '@/components/motion/Float';
import { InboxLoopCard, SentTodayCard, VerifiedLeadCard } from './HeroCards';

/** A floating card: enters after `delay`, then bobs and drifts a little as the page scrolls. */
function Floating({
  children,
  className,
  delay,
  drift,
  distance,
}: {
  children: ReactNode;
  className: string;
  delay: number;
  drift: number;
  distance: number;
}) {
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 600], [0, drift]);

  return (
    <motion.div
      style={reduced ? undefined : { y }}
      initial={reduced ? false : { opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.7, delay, ease: [0.21, 0.8, 0.3, 1] }}
      className={className}
    >
      <Float distance={distance} duration={5 + delay * 2} delay={delay}>
        {children}
      </Float>
    </motion.div>
  );
}

/** The product preview: the interactive campaign card with floating activity cards around it. */
export default function HeroPreview() {
  const { preview } = useLaunch();

  return (
    <div
      data-mode="light"
      className="relative mx-auto grid w-full max-w-[520px] gap-4 text-ink min-[1000px]:max-w-none"
    >
      <motion.div
        initial={{ opacity: 0, y: 36 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.35, ease: [0.21, 0.8, 0.3, 1] }}
        className="grid gap-3.5 rounded-3xl border border-white/60 bg-panel p-4 shadow-[0_40px_90px_-30px_rgb(0_0_0/0.6)] min-[600px]:p-5"
      >
        <LaunchForm />
        <CampaignPreview preview={preview} />
      </motion.div>

      <Floating
        delay={0.9}
        drift={-40}
        distance={8}
        className="hidden min-[1000px]:absolute min-[1000px]:-top-9 min-[1000px]:right-4 min-[1000px]:block"
      >
        <SentTodayCard />
      </Floating>
      <Floating
        delay={1.15}
        drift={-70}
        distance={10}
        className="hidden min-[1000px]:absolute min-[1000px]:top-[300px] min-[1000px]:-right-12 min-[1280px]:-right-20 min-[1000px]:block"
      >
        <VerifiedLeadCard />
      </Floating>
      <Floating
        delay={1.4}
        drift={-20}
        distance={7}
        className="min-[1000px]:absolute min-[1000px]:-bottom-[215px] min-[1000px]:-left-10"
      >
        <InboxLoopCard />
      </Floating>
    </div>
  );
}
