import { ROUTES } from '@leadoko/ui/constants/routes';
import { pageMetadata } from '@leadoko/ui/utils/seo';
import RefundsContent from '@/components/legal/content/RefundsContent';

export const metadata = pageMetadata({
  title: 'Refund and cancellation policy',
  description:
    'Every purchase on Leadoko is final and non-refundable, with two narrow exceptions. Cancelling stops future charges and your service runs to the end of the paid period.',
  path: ROUTES.refunds,
});

export default function RefundsPage() {
  return <RefundsContent />;
}
