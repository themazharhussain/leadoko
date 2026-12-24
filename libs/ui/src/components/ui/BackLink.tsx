import Link from 'next/link';
import { ArrowLeftIcon } from '../icons';

const BACK_STYLE =
  'inline-flex items-center gap-1.5 justify-self-start py-2 font-bold text-[15px] text-muted no-underline hover:text-ink';

type BackLinkProps = { children: string } & ({ href: string } | { onClick: () => void });

/** "Back to campaigns" with a left arrow at the top of a sub-page; a link, or a button for a wizard's steps. */
export default function BackLink(props: BackLinkProps) {
  const content = (
    <>
      <ArrowLeftIcon className="size-4" />
      {props.children}
    </>
  );

  if ('href' in props) {
    return (
      <Link href={props.href} className={BACK_STYLE}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" onClick={props.onClick} className={BACK_STYLE}>
      {content}
    </button>
  );
}
