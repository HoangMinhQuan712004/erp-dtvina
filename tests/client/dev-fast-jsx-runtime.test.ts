import { createRequire } from 'node:module';
import path from 'node:path';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

// vite.config.ts points `__react-jsx-prod` at React's production factory; the test does the same.
vi.mock('__react-jsx-prod', () => {
  const require = createRequire(import.meta.url);
  const dir = path.join(
    path.dirname(require.resolve('react/package.json')),
    'cjs',
  );
  return require(path.join(dir, 'react-jsx-runtime.production.js'));
});

const runtime = await import('../../client/lib/dev-fast-jsx-runtime.js');

type Checked = { _store?: { validated: number } };

describe('dev fast JSX runtime', () => {
  it('marks the elements of a static children list as checked, as the development factory does', () => {
    // An element made by React.createElement (Base UI, shadcn) carries the development `_store`, not yet checked.
    const a = createElement('span') as unknown as Checked;
    const b = createElement('span') as unknown as Checked;
    expect(a._store?.validated).toBe(0);
    runtime.jsxDEV('div', { children: [a, b] }, undefined, true);
    expect(a._store?.validated).toBe(1);
    expect(b._store?.validated).toBe(1);
  });

  it('does the same through jsxs, which the plain runtime alias reaches', () => {
    const a = createElement('span') as unknown as Checked;
    runtime.jsxs('div', { children: [a, 'text'] });
    expect(a._store?.validated).toBe(1);
  });

  it('leaves a dynamic list to react-dom, which checks its keys', () => {
    const a = createElement('span') as unknown as Checked;
    runtime.jsxDEV('div', { children: [a] }, undefined, false);
    expect(a._store?.validated).toBe(0);
  });

  it('builds the element and keeps the key', () => {
    const element = runtime.jsx('div', { id: 'x' }, 'k') as {
      type: string;
      key: string;
      props: { id: string };
    };
    expect(element.type).toBe('div');
    expect(element.key).toBe('k');
    expect(element.props.id).toBe('x');
  });
});
