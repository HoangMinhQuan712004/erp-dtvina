import type { ReactElement } from 'react';

import { RefusedStrip } from '#components/document-form/doc-errors';

import { useDecideRefusals } from './decide-refused.js';

/** The red strip on the paper for an approval the server refused. */
export function DecideRefusedStrip({
  taskId,
}: {
  readonly taskId: string | null | undefined;
}): ReactElement | null {
  const message = useDecideRefusals().get(taskId ?? '');
  return message ? <RefusedStrip kind='approve' message={message} /> : null;
}
