import '@testing-library/jest-dom/vitest';
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { PdfPages } from '../../client/components/print/pdf-pages.js';
import enUS from '../../client/locales/en-US.js';

/**
 * The print preview draws a PDF's pages on canvases (`.agents/rules/print.md`). The PDF reader itself is replaced here:
 * what is tested is the screen around it: every page gets a canvas and is drawn, a file that cannot be read says why
 * and "Try again" opens it again, and a page that fails to draw does the same.
 */
const engine = vi.hoisted(() => ({
  openPdf: vi.fn(),
}));
vi.mock('../../client/components/print/pdf-engine.js', () => engine);

const namespace = '@nocobase/print-pdf-pages-test';
const namespaces = { [namespace]: { 'en-US': async () => ({ default: enUS }) } };

const file = (pages: number, draw = () => Promise.resolve()) => ({
  pages,
  page: async () => ({
    ratio: 1.414,
    draw: () => ({ done: draw(), cancel: vi.fn() }),
  }),
  destroy: vi.fn(),
});

const blob = () => {
  const made = new Blob(['%PDF-1.4']);
  // jsdom's Blob may not read itself; the screen only needs the bytes to hand to the reader.
  if (typeof made.arrayBuffer !== 'function')
    Object.defineProperty(made, 'arrayBuffer', { value: async () => new ArrayBuffer(8) });
  return made;
};

beforeEach(() => {
  engine.openPdf.mockReset();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  // Only the pages near the box are drawn (the reader watches them with an IntersectionObserver); jsdom has none, so every page
  // is reported as near the box the moment it is watched.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(
        private readonly callback: (entries: { target: Element; isIntersecting: boolean }[]) => void,
      ) {}
      observe(target: Element) {
        queueMicrotask(() => this.callback([{ target, isIntersecting: true }]));
      }
      disconnect() {}
      unobserve() {}
    },
  );
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 640 });
});

const view = () => renderWithApp(<PdfPages blob={blob()} />, { namespace, namespaces });

it('puts every page on its own canvas and draws them all', async () => {
  engine.openPdf.mockResolvedValue(file(3));
  await view();
  await waitFor(() => {
    const host = document.querySelector('[data-slot="print-pdf"]')!;
    expect(host.getAttribute('data-pages')).toBe('3');
    expect(host.getAttribute('data-drawn')).toBe('3');
  });
  expect(document.querySelectorAll('canvas[data-slot="print-pdf-page"]')).toHaveLength(3);
  expect(screen.getByLabelText('Page 2 of 3')).toBeTruthy();
});

it('says why a file could not be read and opens it again on "Try again"', async () => {
  engine.openPdf.mockRejectedValueOnce(new Error('Invalid PDF structure')).mockResolvedValue(file(1));
  await view();
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('Invalid PDF structure');
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => {
    expect(document.querySelector('[data-slot="print-pdf"]')!.getAttribute('data-drawn')).toBe('1');
  });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(engine.openPdf).toHaveBeenCalledTimes(2);
});

it('says why a page could not be drawn and draws again on "Try again"', async () => {
  let attempts = 0;
  engine.openPdf.mockImplementation(async () =>
    file(2, () => (attempts++ === 0 ? Promise.reject(new Error('Canvas is too large')) : Promise.resolve())),
  );
  await view();
  expect((await screen.findByRole('alert')).textContent).toContain('Canvas is too large');
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => {
    expect(document.querySelector('[data-slot="print-pdf"]')!.getAttribute('data-drawn')).toBe('2');
  });
  expect(screen.queryByRole('alert')).toBeNull();
});

it('zooms with "+" and "−", draws the pages again at the new size and goes back with "Fit width"', async () => {
  const widths: number[] = [];
  engine.openPdf.mockResolvedValue({
    pages: 1,
    page: async () => ({
      ratio: 1.414,
      draw: (_canvas: HTMLCanvasElement, cssWidth: number) => {
        widths.push(cssWidth);
        return { done: Promise.resolve(), cancel: vi.fn() };
      },
    }),
    destroy: vi.fn(),
  });
  await view();
  const host = () => document.querySelector('[data-slot="print-pdf"]')!;
  await waitFor(() => expect(host().getAttribute('data-drawn')).toBe('1'));
  expect(host().getAttribute('data-zoom')).toBe('100');
  expect(widths.at(-1)).toBe(638);
  expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();

  await userEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  await waitFor(() => expect(host().getAttribute('data-zoom')).toBe('125'));
  // Drawn again at 125% of the box, not scaled up from the 100% drawing.
  await waitFor(() => expect(widths.at(-1)).toBe(798));
  await waitFor(() => expect(host().getAttribute('data-drawn')).toBe('1'));
  expect(screen.getByLabelText('Page 1 of 1').getAttribute('style')).toContain('width');

  await userEvent.click(screen.getByRole('button', { name: 'Fit width' }));
  await waitFor(() => expect(host().getAttribute('data-zoom')).toBe('100'));
  await waitFor(() => expect(widths.at(-1)).toBe(638));
  expect(screen.getByRole('button', { name: 'Fit width' })).toBeDisabled();
});

it('stops zooming at 300%', async () => {
  engine.openPdf.mockResolvedValue(file(1));
  await view();
  const host = () => document.querySelector('[data-slot="print-pdf"]')!;
  await waitFor(() => expect(host().getAttribute('data-drawn')).toBe('1'));
  const more = screen.getByRole('button', { name: 'Zoom in' });
  for (let step = 0; step < 8 && !(more as HTMLButtonElement).disabled; step += 1) await userEvent.click(more);
  await waitFor(() => expect(host().getAttribute('data-zoom')).toBe('300'));
  expect(more).toBeDisabled();
});
