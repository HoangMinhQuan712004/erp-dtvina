import { describe, expect, it, vi } from 'vitest';

import {
  installErrorReporter,
  MAX_REPORTS_PER_PAGE,
} from '#lib/error-reporter';

function setup() {
  const target = new EventTarget();
  const send = vi.fn(() => Promise.resolve());
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
  const reporter = installErrorReporter({
    send,
    appVersion: '1.2.3',
    target: target as unknown as Window,
    location: { pathname: '/settings/users' },
    storage,
  });
  return { target, send, storage, reporter };
}

describe('browser error reporter', () => {
  it('sends an error once per session with the page and version, never the query string', () => {
    const { target, send } = setup();
    const error = new TypeError('x is undefined');
    target.dispatchEvent(
      Object.assign(new Event('error'), {
        error,
        filename: 'https://h/app.js?v=1',
        lineno: 3,
        colno: 9,
      }),
    );
    target.dispatchEvent(
      Object.assign(new Event('error'), {
        error,
        filename: 'https://h/app.js?v=1',
        lineno: 3,
        colno: 9,
      }),
    );
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0]).toMatchObject({
      kind: 'error',
      name: 'TypeError',
      message: 'x is undefined',
      page: '/settings/users',
      appVersion: '1.2.3',
      source: 'https://h/app.js:3:9',
    });
  });

  it('reports unhandled rejections and caps reports per page', () => {
    const { target, send, reporter } = setup();
    target.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: 'boom' }),
    );
    expect(send.mock.calls[0]?.[0]).toMatchObject({
      kind: 'unhandledrejection',
      message: 'boom',
    });
    for (let index = 0; index < MAX_REPORTS_PER_PAGE + 5; index += 1)
      reporter.report('render', new Error(`e${index}`));
    expect(send).toHaveBeenCalledTimes(MAX_REPORTS_PER_PAGE);
  });

  it('remembers what was sent across reloads of the same session and never throws when sending fails', async () => {
    const first = setup();
    first.send.mockRejectedValueOnce(new Error('offline'));
    const same = new Error('same');
    first.reporter.report('render', same);
    await Promise.resolve();
    const again = installErrorReporter({
      send: first.send,
      target: new EventTarget() as unknown as Window,
      location: { pathname: '/' },
      storage: first.storage,
    });
    again.report('render', same);
    expect(first.send).toHaveBeenCalledOnce();
  });

  it('stops listening when uninstalled', () => {
    const { target, send, reporter } = setup();
    reporter.uninstall();
    target.dispatchEvent(
      Object.assign(new Event('error'), { error: new Error('late') }),
    );
    expect(send).not.toHaveBeenCalled();
  });
});
