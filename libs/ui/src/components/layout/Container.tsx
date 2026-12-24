import type { ElementType, HTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

type ContainerProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
};

/** The 1180px page column with a 16px gutter (more on notched phones). */
export default function Container({ as: Tag = 'div', className, ...props }: ContainerProps) {
  return (
    <Tag
      className={cn(
        'relative mx-auto max-w-[1180px] pr-[max(16px,env(safe-area-inset-right))] pl-[max(16px,env(safe-area-inset-left))]',
        className
      )}
      {...props}
    />
  );
}
