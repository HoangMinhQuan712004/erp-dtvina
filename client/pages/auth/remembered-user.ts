/**
 * The sign-in page remembers who signed in last on this device: the username or email they typed, nothing else. No
 * token, no password, no name from the server, so a stolen disk or a shared browser profile learns only a login name
 * that is printed on the sign-in screen of the company anyway. "Not you?" forgets it.
 */
const KEY = 'erp2.login.identifier';

export function readRememberedIdentifier(): string | undefined {
  try {
    const value = window.localStorage.getItem(KEY)?.trim();
    return value ? value : undefined;
  } catch {
    // Private window or blocked site data: the page shows the first-time form.
    return undefined;
  }
}

export function rememberIdentifier(identifier: string): void {
  try {
    window.localStorage.setItem(KEY, identifier.trim());
  } catch {
    // Not remembering is harmless.
  }
}

export function forgetIdentifier(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}

/** Two letters for the avatar of a remembered login name: `thong.le` becomes TL, `an` becomes AN. */
export function initialsOf(identifier: string): string {
  const name = identifier.split('@')[0] ?? identifier;
  const parts = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const first = parts[0] ?? name;
  const last = parts[parts.length - 1] ?? first;
  const letters =
    parts.length > 1
      ? `${first.charAt(0)}${last.charAt(0)}`
      : first.slice(0, 2);
  return letters.toUpperCase();
}
