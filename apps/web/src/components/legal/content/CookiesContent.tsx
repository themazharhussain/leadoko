import { SITE } from '@leadoko/ui/constants/site';
import LegalArticle, { LegalHeading } from '@/components/legal/LegalArticle';

// TODO: legal review before launch. If analytics is ever added, it needs consent first and a section here.

export default function CookiesContent() {
  return (
    <LegalArticle title="Cookie policy">
      <p>Cookies are small files stored on your device when you visit a website. Here’s how {SITE.name} uses them.</p>

      <LegalHeading>Essential cookies only</LegalHeading>
      <p>
        We only use cookies that {SITE.name} needs to work: keeping you signed in, keeping your account secure and
        remembering settings such as light or dark mode. Because they are essential, they don’t need your consent.
      </p>

      <LegalHeading>No tracking or advertising</LegalHeading>
      <p>
        We don’t use analytics, advertising or tracking cookies, and we don’t share cookie data with anyone. If that
        ever changes, we’ll ask for your permission first and update this page.
      </p>

      <LegalHeading>Managing cookies</LegalHeading>
      <p>
        You can block or delete cookies in your browser settings. Blocking essential cookies may stop parts of{' '}
        {SITE.name}, such as signing in, from working.
      </p>
      <p>Questions? Email {SITE.contactEmail}.</p>
    </LegalArticle>
  );
}
