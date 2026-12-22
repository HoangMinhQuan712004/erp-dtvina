import { waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';

import { FeaturesProvider } from '../../client/routing/features-provider.js';
import { renderAuthenticatedClient } from '../helpers/authenticated-client.js';

// index.html preloads GET accounting/financial/framework on a full load unless the last answer of GET /api/features had
// Kế toán off (erp2.features.accountingOff): the provider keeps that memory in step with every answer.
it('forgets "Kế toán off" once the features answer has Kế toán on', async () => {
  localStorage.setItem('erp2.features.accountingOff', '1');
  await renderAuthenticatedClient(
    <FeaturesProvider userId='someone'>
      <span />
    </FeaturesProvider>,
  );
  await waitFor(() =>
    expect(localStorage.getItem('erp2.features.accountingOff')).toBeNull(),
  );
});
