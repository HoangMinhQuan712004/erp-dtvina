import { useMemo, useState } from 'react';

import { keyState, type PersonalKey } from './api-keys/shared.js';
import type { MyDevice } from './auth-util.js';
import { useFigure } from './use-figure.js';

/**
 * Which personal pages have something to do, for the `/me` home (ca-nhan-v4: `/me` opens the first page with work, in the
 * order Kiểm tra bảo mật, Thiết bị, API key, Thông báo, else Hồ sơ). A source that cannot be read counts as "no work", so
 * a failing figure never sends the person to a page for nothing. `undefined` while the answers are still coming.
 */
export type WorkPage = 'security' | 'devices' | 'apiKeys' | 'notifications';

const DENIED_KEYS = 'me/apiKeyDenials';

export function usePersonalWork(): readonly WorkPage[] | undefined {
  const password = useFigure<{ initialPassword: unknown }>('me/passwordState');
  const signIns = useFigure<{ failed: { count: number } }>('me/signIns');
  const devices = useFigure<MyDevice[]>('me/devices');
  const denials = useFigure<{ suggestion: unknown }[]>(DENIED_KEYS);
  const keys = useFigure<PersonalKey[]>('apiKeys');
  const [now] = useState(Date.now);
  const settled = [password, signIns, devices, denials, keys].every(
    (figure) => figure.data !== undefined,
  );
  return useMemo(() => {
    if (!settled) return undefined;
    const keyList = Array.isArray(keys.data) ? keys.data : [];
    const work: WorkPage[] = [];
    if (
      password.data?.initialPassword ||
      (signIns.data?.failed.count ?? 0) >= 3
    )
      work.push('security');
    if (devices.data?.some((device) => device.isNew && device.answer === null))
      work.push('devices');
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
