'use client';

import { KITE_ATTR } from '../../kite/selectors';
import CampaignPreview from './CampaignPreview';
import { useLaunch } from './LaunchProvider';
import ReplyPreview from './ReplyPreview';

/** What the preview "did": the campaign card, then the example yes. A delivered yes hops off the kite line to here. */
export default function LaunchDemo() {
  const { preview } = useLaunch();

  return (
    <div aria-live="polite" className="mt-1.5 max-w-[640px]">
      <div {...{ [KITE_ATTR.landing]: '' }}>
        <CampaignPreview preview={preview} />
      </div>
      {preview.reply ? <ReplyPreview reply={preview.reply} /> : null}
    </div>
  );
}
