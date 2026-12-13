// /settings/api-keys draws the plugin's child pages (create, detail, members, rules) in its own <Outlet>: the override of
// the list page once returned only the list, so "Tạo API key" opened /settings/api-keys/create with nothing on it
// (UI audit 2026-12-13).
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../client/pages/settings/settings-module-page.js', () => ({
  SettingsModulePage: ({ children }: { children: unknown }) => (
    <div data-testid='list-page'>{children as never}</div>
  ),
}));
vi.mock('../../client/hooks/use-list-data.js', () => ({
  useListData: () => ({
    data: { data: [], meta: { total: 0 } },
    error: undefined,
    reload: () => undefined,
  }),
}));
vi.mock('@nocobase/app-plugin-authorization/client', () => ({
  useCan: () => ({ can: true }),
}));
vi.mock('@nocobase/app-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nocobase/app-client')>()),
  useApiClient: () => ({ request: async () => ({ data: null }) }),
  useToaster: () => ({ show: () => undefined }),
}));

import ApiKeysPage from '../../client/pages/settings/technical/api-keys.js';

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path='/settings/api-keys' element={<ApiKeysPage />}>
          <Route path='create' element={<p>create form</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

describe('the system API keys page', () => {
  it('draws the list on its own path', () => {
    at('/settings/api-keys');
    expect(screen.getByTestId('list-page')).toBeTruthy();
    expect(screen.queryByText('create form')).toBeNull();
  });
  it('draws the create page of the plugin on /create', () => {
    at('/settings/api-keys/create');
    expect(screen.getByText('create form')).toBeTruthy();
    expect(screen.queryByTestId('list-page')).toBeNull();
  });
});
