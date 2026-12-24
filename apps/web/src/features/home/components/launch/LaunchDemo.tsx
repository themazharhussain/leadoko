'use client';

import { PREVIEW_PEOPLE, PREVIEW_REPLIES } from '../../constants/content';
import { KITE_ATTR } from '../../kite/selectors';
import CampaignPreview from './CampaignPreview';
import { useLaunch } from './LaunchProvider';
import ReplyPreview from './ReplyPreview';

const LONGEST_REPLY = {
  ...PREVIEW_PEOPLE[0],
  message: PREVIEW_REPLIES.reduce((longest, reply) => (reply.length > longest.length ? reply : longest), ''),
};

/** What the preview "did": the campaign card, then the example yes. A delivered yes hops off the kite line to here. */
export default function LaunchDemo() {
  const { preview } = useLaunch();

  return (
    <div aria-live="polite" className="min-w-0">
      <div {...{ [KITE_ATTR.landing]: '' }}>
        <CampaignPreview preview={preview} />
      </div>
      {/* An unseen card holds the reply's space while a search runs, so the page below never jumps. */}
      <div className="grid *:col-start-1 *:row-start-1">
        <div aria-hidden className="invisible">
          <ReplyPreview reply={LONGEST_REPLY} />
        </div>
        {preview.reply ? <ReplyPreview reply={preview.reply} /> : null}
      </div>
    </div>
  );
}
