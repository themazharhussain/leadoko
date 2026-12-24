import { REPLY_RULES } from '../constants/content';

/** "If this, then that" for every kind of reply. */
export default function ReplyRules() {
  return (
    <dl className="grid border-line border-t">
      {REPLY_RULES.map((rule) => (
        <div
          key={rule.when}
          className="grid items-baseline gap-1.5 border-line border-b py-[22px] min-[860px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] min-[860px]:gap-6"
        >
          <dt className="font-heading font-extrabold text-[clamp(20px,2.4vw,28px)] tracking-[-0.01em]">{rule.when}</dt>
          <dd className="text-lg text-muted">
            <b className="font-bold text-ink">{rule.outcome}</b> {rule.detail}
          </dd>
        </div>
      ))}
    </dl>
  );
}
