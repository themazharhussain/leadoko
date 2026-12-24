import { REPLY_RULES } from '../constants/content';

/** "If this, then that" for every kind of reply. */
export default function ReplyRules() {
  return (
    <dl className="mt-2 grid border-line border-t">
      {REPLY_RULES.map((rule) => (
        <div key={rule.when} className="grid gap-1 border-line border-b py-4 last:border-b-0 last:pb-0">
          <dt className="font-bold font-heading text-xl tracking-[-0.02em]">{rule.when}</dt>
          <dd className="text-muted">
            <b className="font-bold text-ink">{rule.outcome}</b> {rule.detail}
          </dd>
        </div>
      ))}
    </dl>
  );
}
