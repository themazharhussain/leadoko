import Avatar from '@leadoko/ui/components/ui/Avatar';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import StatusTag from '@leadoko/ui/components/ui/StatusTag';
import { ROUTES } from '@leadoko/ui/constants/routes';
import type { ExampleReply } from '../../hooks/useLaunchSimulation';

/** The example "yes" that lands under the preview, styled like the app's Interested card. */
export default function ReplyPreview({ reply }: { reply: ExampleReply }) {
  return (
    <div className="mt-3 grid animate-drop content-start gap-3 rounded-2xl border border-line bg-panel p-5">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <Avatar name={reply.name} tone="hot" />
        <div>
          <div className="font-bold">{reply.name}</div>
          <div className="text-muted text-sm">{reply.role}</div>
        </div>
        <StatusTag tone="hot">Interested</StatusTag>
      </div>
      <p className="text-base leading-normal">“{reply.message}”</p>
      <div className="flex flex-wrap items-center gap-3.5">
        <ButtonLink href={ROUTES.signUp} variant="kite" size="sm" className="px-5">
          Reply
        </ButtonLink>
        <span className="text-[13px] text-muted">Example reply. Only interested people reach you.</span>
      </div>
    </div>
  );
}
