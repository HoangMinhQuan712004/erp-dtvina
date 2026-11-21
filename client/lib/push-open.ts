// A click on a web push notification opens its page. The push worker navigates the tab it controls; a tab opened
// before this browser subscribed is not controlled by the worker, so the browser refuses that navigation and the
// worker posts `webPush.open` instead (patched worker, patches/@nocobase__app-plugin-notification-web-push@0.1.0-beta.9.patch).
// This listener, installed once as the client starts (client/index.tsx), opens the URL in this tab. Only URLs of this
// origin are followed.
export function openPagesFromPushClicks(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator))
    return;
  const container = navigator.serviceWorker;
  container.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { kind?: unknown; url?: unknown } | null;
    if (data?.kind !== 'webPush.open' || typeof data.url !== 'string') return;
    let target: URL;
    try {
      target = new URL(data.url, window.location.href);
    } catch {
      return;
    }
    if (target.origin !== window.location.origin) return;
    if (target.href !== window.location.href)
      window.location.assign(target.href);
  });
  // Messages from a worker queue until the page starts them; addEventListener alone does not.
  container.startMessages();
}
