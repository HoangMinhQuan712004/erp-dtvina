/**
 * Application change (index.html, the fetch preloads of a device that has signed in before): a visitor whose session has
 * ended gets 401s from them. The browser keeps a preloaded answer, whatever its status, for the first request of the same
 * address, so after signing in without a reload the app would be handed those refusals. The sign-in page reads each one
 * itself, which uses the kept answer up.
 */
export function dropEarlyReads(): void {
  for (const link of document.querySelectorAll<HTMLLinkElement>(
    'link[rel="preload"][as="fetch"]',
  )) {
    void fetch(link.href, { credentials: 'include' }).catch(() => undefined);
    link.remove();
  }
}
