import { useEffect, type ReactElement } from 'react';

import type { RecordPageBundle } from '#components/record-page/model';

export function BundleReport({
  bundle,
  onBundle,
}: {
  readonly bundle: RecordPageBundle;
  readonly onBundle: (bundle: RecordPageBundle) => void;
}): null {
  useEffect(() => onBundle(bundle), [bundle, onBundle]);
  return null;
}

export function Locked({
  children,
}: {
  readonly children: string;
}): ReactElement {
  return <p className='text-13 text-muted-foreground'>{children}</p>;
}
