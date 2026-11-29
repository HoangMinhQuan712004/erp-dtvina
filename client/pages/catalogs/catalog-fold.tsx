import { useState, type ReactElement, type ReactNode } from 'react';

import { DocFold } from '#components/document-form';

/**
 * `DocFold` for a catalog form: it opens at the start when `openAtStart` (a required field in it is empty, or it holds an
 * error) and then stays as the person leaves it. `DocFold` follows its `defaultOpen` while the person has not chosen, so the
 * fold would close under the hands of someone who has just filled the required field it opened for; the start value is kept
 * here once. `forceOpen` is for an error that arrives later.
 */
export function CatalogFold({
  openAtStart,
  ...props
}: {
  readonly title: ReactNode;
  readonly summary?: ReactNode;
  readonly openAtStart: boolean;
  readonly forceOpen?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const [start] = useState(openAtStart);
  return <DocFold {...props} defaultOpen={start} />;
}
