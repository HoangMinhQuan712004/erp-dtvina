// The markers that replaced the application's `:has()` rules (perf-client4a, docs/design/perf-client.md section 12):
// the body flags follow the SaveBar and the open overlays, and styles.css keeps no `:has()` selector. The focus markers
// need a real `:focus-visible`, which jsdom lacks; scripts/perf/has-ab.mjs checks them in a browser, pixel by pixel.
import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  installDomMarkers,
  useSaveBarMarker,
} from '../../client/lib/dom-markers.js';

function Bar() {
  useSaveBarMarker();
  return <div data-slot='save-bar' />;
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('dom markers', () => {
  it('flags the body while any SaveBar is mounted', () => {
    const first = render(<Bar />);
    expect(document.body.hasAttribute('data-save-bar')).toBe(true);
    const second = render(<Bar />);
    first.unmount();
    expect(document.body.hasAttribute('data-save-bar')).toBe(true);
    second.unmount();
    expect(document.body.hasAttribute('data-save-bar')).toBe(false);
  });

  it('flags the body while a dialog, alert dialog or bottom sheet is open', async () => {
    installDomMarkers();
    // Base UI's portal container arrives first and what the dialog draws a moment later.
    const portal = document.createElement('div');
    document.body.appendChild(portal);
    await wait();
    expect(document.body.hasAttribute('data-bottom-overlay')).toBe(false);
    portal.innerHTML =
      "<div data-slot='sheet-content' data-side='right'></div>";
    await wait();
    expect(document.body.hasAttribute('data-bottom-overlay')).toBe(false);
    portal.innerHTML = "<div data-slot='alert-dialog-content'></div>";
    await wait();
    expect(document.body.hasAttribute('data-bottom-overlay')).toBe(true);
    portal.remove();
    await wait();
    expect(document.body.hasAttribute('data-bottom-overlay')).toBe(false);
  });

  it('flags an open list, and a list that is a bottom sheet, so a toast never stands on it', async () => {
    const portal = document.createElement('div');
    document.body.appendChild(portal);
    portal.innerHTML = "<div data-slot='combobox-content'></div>";
    await wait();
    expect(document.body.hasAttribute('data-open-list')).toBe(true);
    expect(document.body.hasAttribute('data-list-sheet')).toBe(false);
    portal.innerHTML =
      "<div data-slot='sheet-content' data-side='bottom'><div role='listbox'></div></div>";
    await wait();
    expect(document.body.hasAttribute('data-open-list')).toBe(false);
    expect(document.body.hasAttribute('data-list-sheet')).toBe(true);
    portal.remove();
    await wait();
    expect(document.body.hasAttribute('data-list-sheet')).toBe(false);
  });

  it('leaves no :has() selector in styles.css', () => {
    const css = readFileSync(
      new URL('../../client/styles.css', import.meta.url),
      'utf8',
    ).replace(/\/\*[\s\S]*?\*\//gu, '');
    expect(css).not.toMatch(/:has\(/u);
  });
});
