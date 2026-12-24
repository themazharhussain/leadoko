import type { ReactNode } from 'react';
import Container from '../../components/layout/Container';
import Brand from '../../components/ui/Brand';
import ModeToggle from '../../components/ui/ModeToggle';

/** Sign up and sign in: the logo and one compact card. Nothing else. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <header>
        <Container className="flex min-h-14 items-center justify-end gap-4">
          <ModeToggle />
        </Container>
      </header>

      {/* Fills the space under the header and centres the card in it; tall forms just scroll. */}
      <main className="mx-auto grid w-full max-w-[420px] flex-1 content-center justify-items-center gap-6 pt-2 pr-[max(20px,env(safe-area-inset-right))] pb-20 pl-[max(20px,env(safe-area-inset-left))]">
        <Brand />
        <div className="grid w-full gap-6 rounded-xl border border-line bg-panel p-6 min-[480px]:p-7">{children}</div>
      </main>
    </div>
  );
}

/** "Step 1 of 2", the heading and one line under it. */
export function AuthIntro({ step, title, children }: { step?: string; title: string; children?: ReactNode }) {
  return (
    <div className="grid gap-2">
      {step ? <span className="eyebrow text-brand-strong">{step}</span> : null}
      <h1 className="font-heading font-semibold text-[clamp(24px,3.4vw,28px)] leading-[1.15]">{title}</h1>
      {children ? <p className="text-[15px] text-muted">{children}</p> : null}
    </div>
  );
}
