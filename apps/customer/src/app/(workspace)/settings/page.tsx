import { ROUTES } from '@leadoko/ui/constants/routes';
import { redirect } from 'next/navigation';

export default function Page() {
  redirect(ROUTES.apiKeys);
}
