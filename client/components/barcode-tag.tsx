import { ScanBarcode } from 'lucide-react';
import type { ReactElement } from 'react';

/**
 * Under the name of a line that was scanned (mock ma-vach.html): the code the scanner read, so the person sees what the line came
 * from. Nothing for a line typed by hand.
 */
export function BarcodeTag({
  code,
}: {
  readonly code?: string;
}): ReactElement | null {
  if (!code) return null;
  return (
    <span
      data-slot='barcode-tag'
      className='mt-1 inline-flex w-fit max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-12 text-muted-foreground'
    >
      <ScanBarcode className='size-3 shrink-0' aria-hidden />
      <span className='truncate tabular-nums'>{code}</span>
    </span>
  );
}
