import FreshOnEachVisit from '@leadoko/ui/auth/components/FreshOnEachVisit';
import SignUpFlow from '@leadoko/ui/auth/components/signup/SignUpFlow';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { pageMetadata } from '@leadoko/ui/utils/seo';

// The page waits until we know whether the visitor is signed in, so navigating into it is never instant.
export const instant = false;

export const metadata = pageMetadata({
  title: 'Start free',
  description:
    'Try Leadoko free for 14 days, no card needed. Say who you want to reach and we find them, email them and bring you the replies.',
  path: ROUTES.signUp,
});

export default function SignUpPage() {
  return (
    <FreshOnEachVisit>
      <SignUpFlow />
    </FreshOnEachVisit>
  );
}
