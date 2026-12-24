import { ROUTES } from '@leadoko/ui/constants/routes';
import { pageMetadata } from '@leadoko/ui/utils/seo';
import PrivacyContent from '@/components/legal/content/PrivacyContent';

export const metadata = pageMetadata({
  title: 'Privacy policy',
  description:
    'How Leadoko collects, uses and protects personal data, including for people our customers contact, and how to use your rights.',
  path: ROUTES.privacy,
});

export default function PrivacyPage() {
  return <PrivacyContent />;
}
