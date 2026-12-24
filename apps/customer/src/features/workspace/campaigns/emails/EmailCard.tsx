import Panel from '@leadoko/ui/components/ui/Panel';
import SegmentedControl from '@leadoko/ui/components/ui/SegmentedControl';
import { formatNumber, formatPer100, formatPercent } from '@leadoko/ui/utils/format';
import type { ReactNode } from 'react';
import type { EmailVersion, TemplateEmail } from '../../data/types';
import { plainTags } from '../../shared/emailTags';
import { versionLetter } from './versionLetter';

const replyRate = (v: EmailVersion) => (v.sent ? v.replied / v.sent : 0);

/** The version with the most replies per email sent, once any have gone out. */
function bestOf(versions: readonly EmailVersion[]): number {
  let best = 0;
  for (const [index, v] of versions.entries()) {
    if (replyRate(v) > replyRate(versions[best])) best = index;
  }
  return versions[best].sent ? best : -1;
}

const ROW =
  'grid grid-cols-[minmax(0,1fr)_80px_80px_90px] items-center gap-2.5 px-3.5 py-2.5 max-[760px]:grid-cols-[minmax(0,1fr)_60px_60px_70px]';

type EmailCardProps = {
  email: TemplateEmail;
  index: number;
  /** The version on show. */
  version: number;
  onShow: (version: number) => void;
  /** The buttons at the bottom. */
  children: ReactNode;
};

/** One email of a sequence: its words, its versions side by side, and how each is doing. */
export default function EmailCard({ email, index, version, onShow, children }: EmailCardProps) {
  const shown = email.versions[version];
  const several = email.versions.length > 1;
  const best = bestOf(email.versions);

  return (
    <Panel className="grid gap-2.5 px-5 py-[18px]">
      <span className="font-bold text-muted text-sm">
        Email {index + 1}, {index === 0 ? 'sent first' : 'a short reminder'}
      </span>
      {several ? (
        <SegmentedControl
          variant="pills"
          label="Versions"
          value={String(version)}
          onChange={(next) => onShow(Number(next))}
          options={email.versions.map((v, at) => ({
            value: String(at),
            label: `Version ${versionLetter(at)}`,
            count: `${formatPer100(v.replied, v.sent)} in 100 replied`,
          }))}
        />
      ) : null}
      {index === 0 ? (
        <h3 className="font-bold font-heading text-lg">
          {shown.subject ? plainTags(shown.subject) : <span className="text-warn">No subject yet</span>}
        </h3>
      ) : null}
      <p className="line-clamp-3 whitespace-pre-wrap text-muted">
        {shown.body ? plainTags(shown.body) : <span className="text-warn">Nothing written yet</span>}
      </p>
      {several ? (
        <>
          <div className="grid overflow-hidden rounded-[10px] border border-line text-[15px]">
            <div className={`${ROW} font-bold text-[13px] text-muted`}>
              <span>Version</span>
              <span className="text-right">Sent</span>
              <span className="text-right">Opened</span>
              <span className="text-right">Replied</span>
            </div>
            {email.versions.map((v, at) => (
              <div key={versionLetter(at)} className={`${ROW} border-line border-t`}>
                <span>
                  <b>{versionLetter(at)}</b>
                  {at === best ? <span className="ml-1 font-bold text-[13px] text-ok">Best so far</span> : null}
                </span>
                <span className="text-right tabular-nums">{formatNumber(v.sent)}</span>
                <span className="text-right tabular-nums">{formatPercent(v.opened, v.sent)}</span>
                <span className="text-right tabular-nums">{formatPercent(v.replied, v.sent)}</span>
              </div>
            ))}
          </div>
          <p className="text-muted text-sm">
            We send each version to the same number of people. Once one is clearly better, we use it for everyone.
          </p>
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-2.5">{children}</div>
    </Panel>
  );
}
