import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PushDevicesPage from '../../client/pages/me/push-devices.tsx';
import { renderAuthenticatedClient } from '../helpers/authenticated-client.js';

beforeEach(() => {
  // jsdom has no media queries; the page checks for an installed (standalone) application.
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
  }));
});

describe('browser notifications page', () => {
  it('shows the page heading and reads the signed-in person’s devices from the real Web Push API', async () => {
    const requests: string[] = [];
    await renderAuthenticatedClient(<PushDevicesPage />, {
      afterResponse(request, response) {
        if (new URL(request.url).pathname.includes('/api/webPush/'))
          requests.push(`${request.method} ${response.status}`);
      },
    });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Browser notifications',
      }),
    ).toBeInTheDocument();
    // The page loads the caller's own devices; an authenticated request is answered, not refused.
    await waitFor(() => expect(requests).toContain('GET 200'));
    // No figure tiles over the list: each device's row shows its own state (docs/design/table.md, 2026-11-22).
    expect(document.querySelector('[data-slot="stat-strip"]')).toBeNull();
    expect(document.querySelector('[data-slot="stat-tile"]')).toBeNull();
  });
});
