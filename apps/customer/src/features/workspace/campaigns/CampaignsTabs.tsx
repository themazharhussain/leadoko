import Tabs from '@leadoko/ui/components/ui/Tabs';
import { ROUTES } from '@leadoko/ui/constants/routes';

const TABS = [
  { href: ROUTES.campaigns, label: 'Your campaigns' },
  { href: ROUTES.savedEmails, label: 'Saved emails' },
];

/** Campaigns has two lists: the campaigns themselves and the saved emails they send. */
export default function CampaignsTabs() {
  return <Tabs label="Campaigns" items={TABS} />;
}
