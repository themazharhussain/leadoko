import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { ROUTES } from '@leadoko/ui/constants/routes';
import { initials } from '@leadoko/ui/utils/format';
import type { ExampleReply } from '../../hooks/useLaunchSimulation';

/** The example "yes" that lands under the preview, styled like the app's Interested card. */
export default function ReplyPreview({ reply }: { reply: ExampleReply }) {
  return (
    <div className="mt-3 grid max-w-[640px] animate-drop gap-3 rounded-xl border border-line bg-panel px-5 py-[18px] shadow-[0_18px_40px_-28px_rgba(14,27,44,0.5)]">
      <div className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3">
        <span
          aria-hidden
          className="grid size-10 place-items-center rounded-full bg-red-soft font-bold font-heading text-[15px] text-red"
        >
          {initials(reply.name)}
        </span>
        <div>
          <div className="font-bold">{reply.name}</div>
          <div className="text-muted text-sm">{reply.role}</div>
        </div>
        <span className="rounded-md bg-red-soft px-[9px] py-[3px] font-bold text-[13px] text-red">Interested</span>
      </div>
      <p className="text-[17px] leading-normal">“{reply.message}”</p>
      <div className="flex flex-wrap items-center gap-3.5">
        <ButtonLink href={ROUTES.signUp} size="sm" className="px-4">
          Reply
        </ButtonLink>
        <span className="text-[13px] text-muted">Example reply. Only interested people reach you.</span>
      </div>
    </div>
  );
}
