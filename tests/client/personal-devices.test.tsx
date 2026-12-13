import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DevicesPage from '../../client/pages/me/devices.js';
import { createAuthenticatedClientRenderer } from '../helpers/authenticated-client.js';

const renderAuthenticatedClient = createAuthenticatedClientRenderer();

// Thiết bị đăng nhập (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md). The page runs against the real in-process
// server, which answers only the signed-in person's own sessions. The grouping, the answers and the session ids are
// checked on the server side in tests/server/me-figures.test.ts.

describe('Thiết bị đăng nhập', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));
  });

  it('lists this device in a table, with no button to sign others out when there are none', async () => {
    await renderAuthenticatedClient(<DevicesPage />);
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Signed-in devices/,
      }),
    ).toBeVisible();
    expect(await screen.findByText('This device')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Sign out other devices' }),
    ).toBeNull();
    expect(
      await screen.findByRole('button', { name: /Sign-in history, 30 days/ }),
    ).toBeVisible();
  });
});
