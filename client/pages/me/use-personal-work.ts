import { useEffect, useMemo, useState } from 'react';

import { keyState, type PersonalKey } from './api-keys/shared.js';
import type { MyDevice } from './auth-util.js';
import { useFigure } from './use-figure.js';

/**
 * Which personal pages have something to do, for the `/me` home (ca-nhan-v4: `/me` opens the first page with work, in the
 * order Bảo mật, API key, Thông báo, else Hồ sơ). A source that cannot be read counts as "no work", so
 * a failing figure never sends the person to a page for nothing. `undefined` while the answers are still coming.
 */
export type WorkPage = 'security' | 'apiKeys' | 'notifications';

const DENIED_KEYS = 'me/apiKeyDenials';
const CHANGED = 'erp2:personal-work';

/** A page that has just done one of these things says so, and the menu reads its figures again. */
export const personalWorkChanged = (): void => {
  window.dispatchEvent(new Event(CHANGED));
};

export function usePersonalWork(): readonly WorkPage[] | undefined {
  const password = useFigure<{ initialPassword: unknown }>('me/passwordState');
  const signIns = useFigure<{ failed: { count: number } }>('me/signIns');
  const devices = useFigure<MyDevice[]>('me/devices');
  const denials = useFigure<{ suggestion: unknown }[]>(DENIED_KEYS);
  const keys = useFigure<PersonalKey[]>('apiKeys');
  const [now, setNow] = useState(Date.now);
  const reloads = [password, signIns, devices, denials, keys].map(
    (figure) => figure.reload,
  );
  const [first, second, third, fourth, fifth] = reloads;
  useEffect(() => {
    const again = () => {
      setNow(Date.now());
      for (const reload of [first, second, third, fourth, fifth]) reload();
    };
    window.addEventListener(CHANGED, again);
    return () => window.removeEventListener(CHANGED, again);
  }, [first, second, third, fourth, fifth]);
  const settled = [password, signIns, devices, denials, keys].every(
    (figure) => figure.data !== undefined,
  );
  return useMemo(() => {
    if (!settled) return undefined;
    const keyList = Array.isArray(keys.data) ? keys.data : [];
    const work: WorkPage[] = [];
    if (
      password.data?.initialPassword ||
      (signIns.data?.failed.count ?? 0) >= 3 ||
      devices.data?.some((device) => device.isNew && device.answer === null)
    )
      work.push('security');
    if (
      keyList.some((key) => keyState(key, now) !== 'ok') ||
      (denials.data ?? []).length > 0
    )
      work.push('apiKeys');
    return work;
  }, [
    now,
    settled,
    password.data,
    signIns.data,
    devices.data,
    denials.data,
    keys.data,
  ]);
}
