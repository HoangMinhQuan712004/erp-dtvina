// client/lib/push-open.ts: a tab the push worker does not control opens the page a notification click asks for, and
// only pages of its own origin.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { openPagesFromPushClicks } from '../../client/lib/push-open.ts';

function install() {
  const target = new EventTarget();
  const startMessages = vi.fn();
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: Object.assign(target, { startMessages }),
  });
  const assign = vi.fn();
  vi.stubGlobal('location', {
    ...window.location,
    href: 'http://localhost/main/inbox',
    origin: 'http://localhost',
    assign,
  });
  openPagesFromPushClicks();
  const send = (data: unknown) =>
    target.dispatchEvent(new MessageEvent('message', { data }));
  return { send, assign, startMessages };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('openPagesFromPushClicks', () => {
  it('starts the message queue and opens a page of this origin', () => {
    const { send, assign, startMessages } = install();
    expect(startMessages).toHaveBeenCalled();
    send({ kind: 'webPush.open', url: 'http://localhost/main/approval/1' });
    expect(assign).toHaveBeenCalledWith('http://localhost/main/approval/1');
  });

  it('ignores other origins, other messages and the page already shown', () => {
    const { send, assign } = install();
    send({ kind: 'webPush.open', url: 'https://evil.example/phish' });
    send({ kind: 'webPush.logout' });
    send({ kind: 'webPush.open', url: 'http://localhost/main/inbox' });
    expect(assign).not.toHaveBeenCalled();
  });
});
