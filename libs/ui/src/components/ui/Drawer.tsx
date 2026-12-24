import Sheet, { type SheetProps } from './Sheet';

/** The details of one row, sliding in from the right. Mount it to open it. */
export default function Drawer({ wide = false, ...props }: SheetProps & { wide?: boolean }) {
  return <Sheet placement={wide ? 'sideWide' : 'side'} {...props} />;
}
