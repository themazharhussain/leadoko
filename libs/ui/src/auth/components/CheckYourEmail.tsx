import Link from 'next/link';
import { MailIcon } from '../../components/icons';
import TextButton from '../../components/ui/TextButton';
import { ROUTES } from '../../constants/routes';
import { AuthIntro } from './AuthLayout';

// Must match LINK_MINUTES in the backend's sign-in email (libs/notify/templates/sign-in-link.ts).
const LINK_MINUTES = 10;

type CheckYourEmailProps = {
  email: string;
  /** Back to the form, with what they typed still there, to fix a wrong address. */
  onChangeEmail: () => void;
  /**
   * From the sign-in page: an address without an account gets no email (docs/sign-in.md), so the page says "if" and
   * points a new person to sign up. Never says which case it was.
   */
  signingIn?: boolean;
};

/** After the form: the link is on its way, and where to look for it. */
export default function CheckYourEmail({ email, onChangeEmail, signingIn = false }: CheckYourEmailProps) {
  return (
    <div className="grid gap-7">
      <span aria-hidden className="grid size-14 place-items-center rounded-full bg-hover text-ink">
        <MailIcon className="size-7" />
      </span>
      <AuthIntro title="Check your email">
        {signingIn ? 'If there’s a Leadoko account for ' : 'We sent a sign-in link to '}
        <b className="text-ink [overflow-wrap:anywhere]">{email}</b>
        {signingIn ? ', we’ve sent it a sign-in link.' : '.'} Open it on this device within {LINK_MINUTES} minutes. It
        works once.
      </AuthIntro>
      <div className="grid gap-2 border-line border-t pt-5 text-[15px] text-muted">
        <p>Not there? Look in your spam or junk folder.</p>
        {signingIn ? (
          <p>
            New to Leadoko?{' '}
            <Link href={ROUTES.signUp} className="font-bold text-ink">
              Start a free trial
            </Link>
          </p>
        ) : null}
        <p>
          Wrong address?{' '}
          <TextButton onClick={onChangeEmail} className="font-bold text-ink">
            Use a different email
          </TextButton>
        </p>
      </div>
    </div>
  );
}
