import { ROUTES } from '@leadoko/ui/constants/routes';
import { pageMetadata } from '@leadoko/ui/utils/seo';
import TermsContent from '@/components/legal/content/TermsContent';

export const metadata = pageMetadata({
  title: 'Terms of use',
  description:
    'The terms that cover using Leadoko: your account, acceptable use, free use, your own provider keys, and our responsibilities.',
  path: ROUTES.terms,
});

export default function TermsPage() {
  return <TermsContent />;
}
