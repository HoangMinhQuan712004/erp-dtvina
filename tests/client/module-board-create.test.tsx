// The overview's "new" button stands only for who may make one.
import {
  createTestI18nRuntime,
  TestI18nProvider,
} from '@nocobase/i18n/testing';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { ModuleBoard } from '../../client/components/module-board/board.js';

vi.mock('#hooks/use-list-data', () => ({
  useListData: () => ({
    data: {
      data: {
        today: '2026-12-24',
        total: 1,
        late: 0,
        steps: [],
        open: '',
        rows: [],
        start: null,
      },
    },
  }),
}));

const i18n = await createTestI18nRuntime({ strict: false });

function board(canCreate: boolean) {
  return render(
    <TestI18nProvider runtime={i18n}>
      <MemoryRouter>
        <ModuleBoard
          module='sales'
          steps={{}}
          art={{}}
          createStep='orders'
          createLabel='New order'
          createPath='/sales/orders/new'
          canCreate={canCreate}
          scopes={[]}
          fallback={<p />}
          start={() => []}
        />
      </MemoryRouter>
    </TestI18nProvider>,
  );
}

describe('module board', () => {
  it('offers the new button to who may make one', () => {
    board(true);
    expect(screen.getByRole('button', { name: 'New order' })).toBeDefined();
  });

  it('offers none to who may only look', () => {
    board(false);
    expect(screen.queryByRole('button', { name: 'New order' })).toBeNull();
  });
});
