import Link, { type LinkProps } from 'next/link';
import type { AnchorHTMLAttributes } from 'react';
import { type ButtonStyleProps, buttonClasses } from './buttonStyles';

type ButtonLinkProps = LinkProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & ButtonStyleProps;

/** A navigation that looks like a button. Use <Button> for actions, this for moving to a page. */
export default function ButtonLink({ variant, size, danger, className, ...props }: ButtonLinkProps) {
  return <Link className={buttonClasses({ variant, size, danger, className })} {...props} />;
}
