import AuthLayout from '@leadoko/ui/auth/components/AuthLayout';
import FreshOnEachVisit from '@leadoko/ui/auth/components/FreshOnEachVisit';
import LinkErrorToast from '@leadoko/ui/auth/components/LinkErrorToast';
import SignInForm from '@leadoko/ui/auth/components/SignInForm';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { pageMetadata } from '@leadoko/ui/utils/seo';

// The page waits until we know whether the visitor is signed in, so navigating into it is never instant.
export const instant = false;

export const metadata = pageMetadata({
  title: 'Sign in',
  description: 'Sign in to Leadoko to see who said yes and look after your campaigns.',
  path: ROUTES.signIn,
  index: false,
});

export default function SignInPage() {
  return (
    <AuthLayout>
      <LinkErrorToast />
      <FreshOnEachVisit>
        <SignInForm />
      </FreshOnEachVisit>
    </AuthLayout>
  );
}
