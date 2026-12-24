import { showToast } from '@leadoko/ui/utils/toast';
import type { RedirectReply } from '@/api/mailboxesApi';

/** Send the browser where the API said (Microsoft or Google sign-in). With no API there is nowhere to go yet. */
export function followRedirect({ url }: RedirectReply): void {
  if (url) window.location.assign(url);
  // TODO: Apply api here. Only reached while the endpoint answers from example data.
  else showToast('This opens once the app is live.');
}
