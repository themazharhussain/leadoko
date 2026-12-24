import Sheet, { type SheetProps } from './Sheet';

/** A window in the middle of the screen, for a task with its own steps. Mount it to open it. */
export default function Modal({ wide = false, ...props }: SheetProps & { wide?: boolean }) {
  return <Sheet placement={wide ? 'centreWide' : 'centre'} {...props} />;
}
