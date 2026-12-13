import {
  keyState,
  type KeyState,
  type PersonalKey,
} from './api-keys/shared.js';
import type { AccountItem, MyDevice, Provider } from './auth-util.js';

/**
 * The checks of Kiểm tra bảo mật (ca-nhan-v4/ghi-chu.md): five things looked at every time the page opens, each either
 * something to do (amber), fine, or, for the Google link, a tip that is not counted as work. Pure, so the rules are tested
 * without a page. A source that could not be read is `null` and its check is left out instead of passing it as fine.
 */
export type CheckId =
  'password' | 'method' | 'devices' | 'keys' | 'failed' | 'link';
export type CheckTone = 'todo' | 'ok' | 'tip';

export interface CheckInput {
  readonly initialPassword: {
    readonly setAt: string;
    readonly setByName: string | null;
  } | null;
  readonly accounts: readonly AccountItem[] | null;
  readonly providers: readonly Provider[] | null;
  readonly devices: readonly MyDevice[] | null;
  readonly keys: readonly PersonalKey[] | null;
  readonly failed: {
    readonly count: number;
    readonly lastAt: string | null;
  } | null;
}

export interface Check {
  readonly id: CheckId;
  readonly tone: CheckTone;
  /** The device that is new, or the key that needs its owner: what the line is about. */
  readonly device?: MyDevice;
  readonly key?: PersonalKey;
  readonly keyState?: KeyState;
}

/** Wrong passwords at or above this count in 30 days become something to do. */
export const FAILED_TODO = 3;

const KEY_ORDER: readonly KeyState[] = ['expired', 'expiresSoon', 'idle'];

export function buildChecks(input: CheckInput, now = Date.now()): Check[] {
  const checks: Check[] = [];
  const hasPassword = input.accounts?.some(
    (account) => account.providerId === 'credential',
  );
  if (input.accounts)
    checks.push({
      id: 'password',
      tone: input.initialPassword && hasPassword ? 'todo' : 'ok',
    });
  if (input.accounts) checks.push({ id: 'method', tone: 'ok' });
  if (input.devices) {
    const fresh = input.devices.find((device) => device.isNew);
    checks.push({
      id: 'devices',
      tone: fresh ? 'todo' : 'ok',
      ...(fresh ? { device: fresh } : {}),
    });
  }
  if (input.keys && input.keys.length > 0) {
    const ranked = input.keys
      .map((key) => ({ key, state: keyState(key, now) }))
      .filter((item) => item.state !== 'ok')
      .sort((a, b) => KEY_ORDER.indexOf(a.state) - KEY_ORDER.indexOf(b.state));
    const worst = ranked[0];
    checks.push({
      id: 'keys',
      tone: worst ? 'todo' : 'ok',
      ...(worst ? { key: worst.key, keyState: worst.state } : {}),
    });
  }
  if (input.failed)
    checks.push({
      id: 'failed',
      tone: input.failed.count >= FAILED_TODO ? 'todo' : 'ok',
    });
  const unlinked = (input.providers ?? []).some(
    (provider) =>
      !(input.accounts ?? []).some(
        (account) => account.providerId === provider.id,
      ),
  );
  if (input.providers && input.accounts && unlinked)
    checks.push({ id: 'link', tone: 'tip' });
  // Things to do first, then the fine ones, then the tip; each group keeps the order above.
  const rank: Record<CheckTone, number> = { todo: 0, ok: 1, tip: 2 };
  return checks
    .map((check, index) => ({ check, index }))
    .sort(
      (a, b) => rank[a.check.tone] - rank[b.check.tone] || a.index - b.index,
    )
    .map((item) => item.check);
}

/** How many checks are something to do: the number in "2 việc nên làm" and the flag on the menu. */
export const todoCount = (checks: readonly Check[]): number =>
  checks.filter((check) => check.tone === 'todo').length;

/** How many things were looked at: a tip is not one of them. */
export const checkedCount = (checks: readonly Check[]): number =>
  checks.filter((check) => check.tone !== 'tip').length;
