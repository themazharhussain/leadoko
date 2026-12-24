import type { ReactNode } from 'react';
import Container from '../../components/layout/Container';
import Brand from '../../components/ui/Brand';
import ModeToggle from '../../components/ui/ModeToggle';

/** Sign up and sign in: the logo, the light and dark switch, and one short column. Nothing else. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <header>
        <Container className="flex min-h-[76px] items-center justify-between gap-4">
          <Brand />
          <ModeToggle />
        </Container>
      </header>

      {/* Fills the space under the header and centres the form in it; tall forms just scroll. */}
      <main className="mx-auto grid w-full max-w-[520px] flex-1 content-center gap-7 pt-6 pr-[max(20px,env(safe-area-inset-right))] pb-20 pl-[max(20px,env(safe-area-inset-left))]">
        {children}
      </main>
    </div>
  );
}

/** "Step 1 of 2", the heading and one line under it. */
export function AuthIntro({ step, title, children }: { step?: string; title: string; children?: ReactNode }) {
  return (
    <div className="grid gap-3">
      {step ? <span className="font-bold text-muted">{step}</span> : null}
      <h1 className="font-bold font-heading text-[clamp(28px,4vw,36px)] leading-[1.1]">{title}</h1>
      {children ? <p className="text-[17px] text-muted">{children}</p> : null}
    </div>
  );
}
