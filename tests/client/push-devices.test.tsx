import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import PushDevicesPage from '../../client/pages/me/push-devices.tsx';

// Rewritten (stale before): the page "Thông báo trình duyệt" no longer draws a heading or reads the devices itself. Since
// the /me v4 round (342f4212) the browsers that receive push are the "Nơi nhận" block of Thông báo, and `/me/push-devices`
// only forwards there, so a saved link still lands on the right page and keeps its query and hash.
function Where() {
  const { pathname, search, hash } = useLocation();
  return <output data-testid='where'>{`${pathname}${search}${hash}`}</output>;
}

describe('browser notifications page', () => {
  it('forwards the old address to Thông báo and keeps its query and hash', () => {
    render(
      <MemoryRouter initialEntries={['/me/push-devices?from=system#devices']}>
        <Routes>
          <Route path='/me/push-devices' element={<PushDevicesPage />} />
          <Route path='/me/notifications' element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/me/notifications?from=system#devices',
    );
  });
});
