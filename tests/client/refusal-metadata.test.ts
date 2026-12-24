import { ApiClientError } from '@nocobase/app-client';
import { expect, test } from 'vitest';

import { installRefusalMetadata } from '../../client/lib/refusal-metadata.js';
import { refusalText } from '../../client/pages/sales/selling/refusal-text.js';

test("a refusal's values reach the sentence that names them", () => {
  installRefusalMetadata();
  const error = new ApiClientError('for developers', {
    status: 400,
    reason: 'OVER_LIMIT',
    payload: { error: { metadata: { limit: '5.000' } } },
    method: 'POST',
    url: '/x',
  });
  const t = (key: string, options?: Record<string, unknown>) =>
    `${key} ${String(options?.limit)}`;
  expect(refusalText(error, t, 'no')).toBe('docs.errors.OVER_LIMIT 5.000');
});
