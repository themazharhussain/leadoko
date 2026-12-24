import SiteHeader from '../../components/layout/SiteHeader';
import QueryProvider from '../../components/providers/QueryProvider';
import HeaderAccount, { MenuSignIn } from './HeaderAccount';

/** The website's header with the visitor's account in it. The bar and the phone menu share one session check. */
export default function AccountHeader({ overNight }: { overNight?: boolean }) {
  return (
    <QueryProvider>
      <SiteHeader overNight={overNight} account={<HeaderAccount />} menuAccount={<MenuSignIn />} />
    </QueryProvider>
  );
}
