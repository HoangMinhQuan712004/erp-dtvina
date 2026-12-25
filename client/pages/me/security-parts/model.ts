/** Pure parts of Bảo mật: what needs the person now, and the words for a time, a network and a machine. */
import {
  keyState,
  type KeyState,
  type PersonalKey,
} from '../api-keys/shared.js';
import type { MyDevice } from '../auth-util.js';

/** Wrong passwords in a row from which the page calls them out. */
export const FAILED_TODO = 3;

export interface Attempt {
  readonly at: string;
  readonly browser: string | null;
  readonly os: string | null;
  readonly ok: boolean;
}

/** One thing to do, in the banner. */
export type Task =
  | { readonly kind: 'device'; readonly device: MyDevice }
  | {
      readonly kind: 'password';
      readonly setAt: string;
      readonly setByName: string | null;
    }
  | { readonly kind: 'failed'; readonly count: number }
  | {
      readonly kind: 'key';
      readonly key: PersonalKey;
      readonly state: KeyState;
    };

/** What needs the person, the most pressing first. A source that could not be read adds nothing. */
export function tasksOf(
  input: {
    readonly devices: readonly MyDevice[] | null;
    readonly initialPassword: {
      readonly setAt: string;
      readonly setByName: string | null;
    } | null;
    readonly hasPassword: boolean;
    readonly failed: number;
    readonly keys: readonly PersonalKey[] | null;
  },
  now = Date.now(),
): readonly Task[] {
  const tasks: Task[] = (input.devices ?? [])
    .filter((device) => device.isNew)
    .map((device) => ({ kind: 'device', device }));
  if (input.initialPassword && input.hasPassword)
    tasks.push({ kind: 'password', ...input.initialPassword });
  if (input.failed >= FAILED_TODO)
    tasks.push({ kind: 'failed', count: input.failed });
  for (const key of input.keys ?? []) {
    const state = keyState(key, now);
    if (state === 'expired' || state === 'expiresSoon')
      tasks.push({ kind: 'key', key, state });
  }
  return tasks;
}

/** `113.22.4.0/24` reads `113.22.4.x`. */
export const networkOf = (place: string): string =>
  place.replace(/\.0\/24$/u, '.x');

export const isPhone = (device: {
  readonly browser: string | null;
  readonly os: string | null;
}): boolean =>
  /iPhone|iPad|iOS|Android|Mobile/iu.test(
    `${device.browser ?? ''} ${device.os ?? ''}`,
  );

/** 0 for today, 1 for yesterday, counted by the calendar of the browser. */
export function daysAgo(iso: string, now = new Date()): number {
  const day = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((day(now) - day(new Date(iso))) / 86_400_000);
}
