import { ExternalLinkIcon } from '@leadoko/ui/components/icons';
import ButtonLink from '@leadoko/ui/components/ui/ButtonLink';
import { cn } from '@leadoko/ui/utils/cn';

type OutLinkProps = { href: string; children: string; size?: 'sm'; className?: string };

/** A button to a Google or Microsoft page, opened in a new tab, with the icon that says so. */
export default function OutLink({ href, children, size, className }: OutLinkProps) {
  return (
    <ButtonLink
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      variant="ghost"
      size={size}
      className={cn(className)}
    >
      {children}
      <ExternalLinkIcon className="size-4" />
    </ButtonLink>
  );
}
