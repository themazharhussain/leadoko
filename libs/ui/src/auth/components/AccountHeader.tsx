import SiteHeader from '../../components/layout/SiteHeader';
import QueryProvider from '../../components/providers/QueryProvider';
import HeaderAccount, { MenuSignIn } from './HeaderAccount';

/** The website's header with the visitor's account in it. The bar and the phone menu share one session check. */
export default function AccountHeader({ overHero }: { overHero?: boolean }) {
  return (
    <QueryProvider>
      <SiteHeader overHero={overHero} account={<HeaderAccount />} menuAccount={<MenuSignIn />} />
    </QueryProvider>
  );
}
