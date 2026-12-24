import { waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { FeaturesProvider } from '../../client/routing/features-provider.js';
import { renderAuthenticatedClient } from '../helpers/authenticated-client.js';

// index.html preloads GET accounting/financial/framework on a full load only when the last answer of GET /api/features had
// Kế toán on (erp2.features.accountingOff is '0'): the provider keeps that memory in step with every answer.
it('forgets "Kế toán off" once the features answer has Kế toán on', async () => {
  localStorage.setItem('erp2.features.accountingOff', '1');
  await renderAuthenticatedClient(
    <FeaturesProvider userId='someone'>
      <span />
    </FeaturesProvider>,
  );
  await waitFor(() =>
    expect(localStorage.getItem('erp2.features.accountingOff')).toBe('0'),
  );
});
