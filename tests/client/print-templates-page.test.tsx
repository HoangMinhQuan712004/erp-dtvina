import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import PrintTemplatesPage from '../../client/pages/print/templates.js';

const namespace = '@nocobase/print-templates-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

const template = (id: string, targetKey: string, extra = {}) => ({
  id,
  targetKind: 'document',
  targetKey,
  name: `${targetKey} (standard print format)`,
  format: 'docx',
  description: null,
  active: true,
  isDefault: true,
  whenField: null,
  whenValue: null,
  builtin: true,
  edited: false,
  defaultPrintLanguage: null,
  revision: 1,
  revisionId: `${id}-r1`,
  fileName: null,
  size: 1,
  updatedAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  ...extra,
});

async function render(answer: (path: string) => unknown) {
  await renderWithApp(
    <Routes>
      <Route
        path='/settings/print/templates'
        element={<PrintTemplatesPage />}
      />
    </Routes>,
    {
      route: '/settings/print/templates',
      namespace,
      namespaces,
      fetch: answerApi((call) => answer(call.path) as never),
    },
  );
}

describe('the print templates page', () => {
  it('shows no count in the filter while the templates are still loading', async () => {
    // Neither request ever answers: the page is in its loading state for the whole test.
    await render(() => new Promise<Response>(() => undefined));
    const filter = await screen.findByRole('combobox', {
      name: enUS.chungTu.print.viewLabel,
    });
    expect(filter).toHaveTextContent('All');
    expect(filter).not.toHaveTextContent('(0)');
  });

  it('counts the types once the templates have come', async () => {
    await render((path) => {
      if (path === 'print/templates')
        return { data: [template('a', 'invoice'), template('b', 'receipt')] };
      if (path === 'print/targets')
        return {
          data: {
            documents: [
              { key: 'invoice', titleKey: 'print.admin.title' },
              { key: 'receipt', titleKey: 'print.admin.templatesTab' },
            ],
            reports: [],
          },
        };
      return undefined;
    });
    const filter = await screen.findByRole('combobox', {
      name: enUS.chungTu.print.viewLabel,
    });
    await waitFor(() => expect(filter).toHaveTextContent('All (2)'));
  });

  it('shows each type as a card with the first page of its template, and the list on request', async () => {
    await render((path) => {
      if (path === 'print/templates')
        return { data: [template('a', 'invoice'), template('b', 'receipt')] };
      if (path === 'print/targets')
        return {
          data: {
            documents: [
              { key: 'invoice', titleKey: 'print.admin.title' },
              { key: 'receipt', titleKey: 'print.admin.templatesTab' },
            ],
            reports: [],
          },
        };
      return undefined;
    });
    const gallery = await screen.findByTestId('print-gallery');
    const pictures = gallery.querySelectorAll('img');
    expect(pictures).toHaveLength(2);
    // The address carries the revision, so a new file shows a new picture.
    expect(pictures[0]?.getAttribute('src')).toMatch(
      /print\/templates\/a\/thumbnail\?v=a-r1$/,
    );
    expect(gallery.querySelectorAll('button')).toHaveLength(2);
  });
});
