// The patched web push worker (patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.9.patch) with the
// application's options (server/plugins.ts): what a notification shows, and what a click does in each kind of tab.
// The worker source runs against a minimal fake service worker global.
import { readFileSync } from 'node:fs';

import { workerSource } from '@nocobase/app-plugin-notification-web-push/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const SCOPE = 'https://erp.example.test/main/';

type Listener = (event: Record<string, unknown>) => void;

interface FakeClient {
  url: string;
  focus: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn>;
  postMessage: ReturnType<typeof vi.fn>;
}

function load(clients: FakeClient[]) {
  const listeners = new Map<string, Listener>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const openWindow = vi.fn(async () => null);
  const self = {
    addEventListener: (type: string, listener: Listener) =>
      listeners.set(type, listener),
    skipWaiting: async () => {},
    registration: {
      scope: SCOPE,
      showNotification: async (
        title: string,
        options: Record<string, unknown>,
      ) => {
        shown.push({ title, options });
      },
    },
    clients: {
      matchAll: async () => clients,
      openWindow,
      claim: async () => {},
    },
  };
  const source = workerSource({
    title: 'Quốc Thắng ERP',
    icon: 'assets/icon-192.png',
    badge: 'assets/badge-96.png',
    openLabel: 'Mở',
    laterLabel: 'Để sau',
  });
  const Notification = { maxActions: 2 };
  new Function('self', 'Notification', 'indexedDB', 'URL', source)(
    self,
    Notification,
    undefined,
    URL,
  );
  async function dispatch(type: string, event: Record<string, unknown>) {
    let pending: Promise<unknown> = Promise.resolve();
    listeners.get(type)?.({
      ...event,
      waitUntil: (promise: Promise<unknown>) => (pending = promise),
    });
    await pending;
  }
  return { dispatch, shown, openWindow };
}

function client(url: string, controlled: boolean): FakeClient {
  const self: FakeClient = {
    url,
    focus: vi.fn(async () => self),
    navigate: vi.fn(async (target: string) => {
      if (!controlled)
        throw new TypeError(
          'This service worker is not the client’s active service worker.',
        );
      return { ...self, url: target };
    }),
    postMessage: vi.fn(),
  };
  return self;
}

const push = (payload: object) => ({ data: { json: () => payload } });

describe('web push worker', () => {
  it('shows the app icon, the badge, the time and Open/Later on every notification', async () => {
    const worker = load([]);
    await worker.dispatch(
      'push',
      push({
        title: 'Cần duyệt: DH-0012',
        body: 'Lan gửi',
        url: '/main/approval/1',
      }),
    );
    expect(worker.shown).toHaveLength(1);
    const { title, options } = worker.shown[0];
    expect(title).toBe('Cần duyệt: DH-0012');
    expect(options.body).toBe('Lan gửi');
    expect(options.icon).toBe(`${SCOPE}assets/icon-192.png`);
    expect(options.badge).toBe(`${SCOPE}assets/badge-96.png`);
    expect(typeof options.timestamp).toBe('number');
    expect(options.actions).toEqual([
      { action: 'open', title: 'Mở' },
      { action: 'later', title: 'Để sau' },
    ]);
    expect(options.data).toEqual({ url: `${SCOPE}approval/1` });
  });

  it('falls back to the app name when a push has no title', async () => {
    const worker = load([]);
    await worker.dispatch('push', push({}));
    expect(worker.shown[0].title).toBe('Quốc Thắng ERP');
  });

  const click = (url: string, action = '') => ({
    action,
    notification: { close: vi.fn(), data: { url } },
  });

  it('focuses and navigates a tab the worker controls', async () => {
    const tab = client(`${SCOPE}inbox`, true);
    const worker = load([tab]);
    await worker.dispatch('notificationclick', click(`${SCOPE}approval/1`));
    expect(tab.focus).toHaveBeenCalled();
    expect(tab.navigate).toHaveBeenCalledWith(`${SCOPE}approval/1`);
    expect(tab.postMessage).not.toHaveBeenCalled();
    expect(worker.openWindow).not.toHaveBeenCalled();
  });

  it('asks a tab opened before subscribing to open the page itself', async () => {
    const tab = client(`${SCOPE}inbox`, false);
    const worker = load([tab]);
    await worker.dispatch('notificationclick', click(`${SCOPE}approval/1`));
    expect(tab.focus).toHaveBeenCalled();
    // Plugin 0.1.0-beta.15 asks the tab itself (its client follows `webPush.navigate`); the application's own patch of
    // this click, which used `webPush.open`, is no longer needed (.agents/rules/shell.md, Web Push).
    expect(tab.postMessage).toHaveBeenCalledWith({
      kind: 'webPush.navigate',
      url: `${SCOPE}approval/1`,
    });
    expect(worker.openWindow).not.toHaveBeenCalled();
  });

  it('opens a window when no tab of the app is open, and still navigates a tab that cannot be focused', async () => {
    const none = load([]);
    await none.dispatch('notificationclick', click(`${SCOPE}approval/1`));
    expect(none.openWindow).toHaveBeenCalledWith(`${SCOPE}approval/1`);

    // A tab that cannot be focused is still navigated (plugin 0.1.0-beta.15); the earlier patch opened a window instead.
    const tab = client(`${SCOPE}inbox`, true);
    tab.focus.mockRejectedValue(new Error('Not allowed to focus a window.'));
    const unfocusable = load([tab]);
    await unfocusable.dispatch(
      'notificationclick',
      click(`${SCOPE}approval/1`),
    );
    expect(tab.navigate).toHaveBeenCalledWith(`${SCOPE}approval/1`);
  });

  it('only closes the notification on Later', async () => {
    const tab = client(`${SCOPE}inbox`, true);
    const worker = load([tab]);
    const event = click(`${SCOPE}approval/1`, 'later');
    await worker.dispatch('notificationclick', event);
    expect(event.notification.close).toHaveBeenCalled();
    expect(tab.focus).not.toHaveBeenCalled();
    expect(worker.openWindow).not.toHaveBeenCalled();
  });

  it('never leaves the application scope', async () => {
    const worker = load([]);
    await worker.dispatch(
      'notificationclick',
      click('https://evil.example/phish'),
    );
    expect(worker.openWindow).toHaveBeenCalledWith(SCOPE);
  });
});

// A tap on a push notice tells the server once, so the personal Thông báo page can say how many of a kind were opened
// (`POST /api/me/notificationOpens`). The report is in the patch file; the worker below runs it only once `pnpm install`
// has applied that patch to the installed package, so the behaviour is skipped, not faked, before then.
describe('the report of a tapped notice', () => {
  afterEach(() => vi.unstubAllGlobals());
  const patch = readFileSync(
    'patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.15.patch',
    'utf8',
  );
  const applied = workerSource({}).includes('notificationOpens');

  it('is in the patch file, to the personal route and only for a real tap', () => {
    expect(patch).toContain(
      "api/me/notificationOpens', self.registration.scope",
    );
    expect(patch).toContain("if (event.action === 'later') return;");
  });

  it.skipIf(!applied)(
    'posts the kind in the tag once per tap, and nothing for Later or a tag without a kind',
    async () => {
      const fetched = vi.fn(async () => ({ ok: true }));
      vi.stubGlobal('fetch', fetched);
      const worker = load([]);
      const tap = (tag: string, action = '') => ({
        action,
        notification: { close: vi.fn(), tag, data: { url: `${SCOPE}inbox` } },
      });
      await worker.dispatch(
        'notificationclick',
        tap('erp2.record.comment:abc123'),
      );
      await worker.dispatch('notificationclick', tap('web-push'));
      await worker.dispatch(
        'notificationclick',
        tap('erp2.record.comment:abc123', 'later'),
      );
      expect(fetched).toHaveBeenCalledTimes(1);
      expect(fetched).toHaveBeenCalledWith(
        `${SCOPE}api/me/notificationOpens`,
        expect.objectContaining({
          method: 'POST',
          credentials: 'include',
          body: JSON.stringify({ kind: 'erp2.record.comment' }),
        }),
      );
    },
  );
});
