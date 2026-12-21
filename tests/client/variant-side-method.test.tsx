// Chạy thử qt-mold mục 7: "Cách tính giá" of a variant item showed the raw key "movingAverage".
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import type { ItemPanel } from '../../client/pages/stock/data.js';
import { VariantSideGroups } from '../../client/pages/stock/variants/side-groups.js';
import type { VariantGrid } from '../../client/pages/stock/variants/use-variant-grid.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

async function show(method: string) {
  await renderWithApp(
    <VariantSideGroups
      parent={{ attributes: [] } as unknown as VariantGrid}
      attributes={{}}
      panel={{ effectiveMethod: method } as unknown as ItemPanel}
    />,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => new Response(null, { status: 404 })),
      services: authorizationServices,
    },
  );
}

describe('the costing method of a variant item', () => {
  it('is spelled in words when the server names it by key', async () => {
    await show('movingAverage');
    expect(await screen.findByText('Moving average')).toBeVisible();
    expect(screen.queryByText('movingAverage')).not.toBeInTheDocument();
  });

  it('is spelled in words when the server names it by its long name', async () => {
    await show('Moving Average');
    expect(await screen.findByText('Moving average')).toBeVisible();
  });
});
