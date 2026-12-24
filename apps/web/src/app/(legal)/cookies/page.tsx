import { ROUTES } from '@leadoko/ui/constants/routes';
import { pageMetadata } from '@leadoko/ui/utils/seo';
import CookiesContent from '@/components/legal/content/CookiesContent';

export const metadata = pageMetadata({
  title: 'Cookie policy',
  description: 'Which cookies Leadoko uses, why, and how to change your choice.',
  path: ROUTES.cookies,
});

export default function CookiesPage() {
  return <CookiesContent />;
}
