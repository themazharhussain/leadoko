import Link from 'next/link';
import { ROUTES } from '../../constants/routes';
import { SITE, SOCIAL_LINKS } from '../../constants/site';
import Brand from '../ui/Brand';
import ButtonLink from '../ui/ButtonLink';
import Container from './Container';
import CopyrightYear from './CopyrightYear';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { label: 'How it works', href: ROUTES.howItWorks },
      { label: 'Features', href: ROUTES.features },
      { label: 'Pricing', href: ROUTES.pricing },
      { label: 'FAQ', href: ROUTES.faq },
      { label: 'Log in', href: ROUTES.signIn },
    ],
  },
  { title: 'Follow', links: SOCIAL_LINKS },
  {
    title: 'Legal',
    links: [
      { label: 'Terms of use', href: ROUTES.terms },
      { label: 'Privacy policy', href: ROUTES.privacy },
      { label: 'Refunds', href: ROUTES.refunds },
      { label: 'Cookie policy', href: ROUTES.cookies },
    ],
  },
] as const;

export default function SiteFooter() {
  return (
    <footer className="border-line border-t bg-panel text-[15px] text-muted">
      <Container className="grid grid-cols-2 gap-x-8 gap-y-10 py-14 md:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))] md:gap-10 md:py-20">
        <div className="col-span-2 grid max-w-[340px] content-start justify-items-start gap-4 md:col-span-1">
          <Brand />
          <p>{SITE.tagline}</p>
          <ButtonLink href={ROUTES.signUp} variant="primary">
            Start free trial
          </ButtonLink>
        </div>

        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title} className="grid content-start justify-items-start gap-1">
            <b className="mb-1 font-heading font-semibold text-base text-ink tracking-[-0.01em]">{column.title}</b>
            {column.links.map((link) => (
              <Link key={link.label} href={link.href} className="py-1.5 text-muted no-underline hover:text-ink">
                {link.label}
              </Link>
            ))}
          </nav>
        ))}
      </Container>

      <Container className="pt-2 pb-8 text-[13px]">
        <span>
          © <CopyrightYear /> {SITE.name}
        </span>
      </Container>
    </footer>
  );
}
