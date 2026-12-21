// Chạy thử qt-mold mục 3: the form of a NEW attribute has no record page yet, and its value lines draw the cell "Biến thể dùng"
// (`ValueUsage`). It used `useRecordPage()`, which throws outside a RecordPage, so adding a value line took the form down.
// A new attribute's cell stays quiet (empty for a blank value, 0 for a typed one) and asks the server nothing.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { ValueUsage } from '../../client/pages/stock/variants/attribute-usage.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const asked = vi.fn((_: { path: string }) => new Response(null, { status: 404 }));

describe('the usage cell of an attribute value line', () => {
  it('draws on the form of a new attribute (no record page) without throwing, and calls no usage route', async () => {
    await renderWithApp(
      <>
        <div data-testid='typed'>
          <ValueUsage row={{ key: 'a', values: { attributeValue: 'Đỏ' } }} />
        </div>
        <div data-testid='blank'>
          <ValueUsage row={{ key: 'b', values: {} }} />
        </div>
      </>,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(asked),
        services: authorizationServices,
      },
    );
    expect(screen.getByTestId('typed').textContent).toBe('0');
    expect(screen.getByTestId('blank').textContent).toBe('');
    expect(asked.mock.calls.filter(([call]) => call.path.includes('usage'))).toEqual([]);
  });
});
