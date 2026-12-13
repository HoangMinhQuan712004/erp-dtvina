import type { MyDevice } from './auth-util.js';

/** "Firefox trên Windows", from a device's browser and system. */
export function deviceName(
  device: Pick<MyDevice, 'browser' | 'os'>,
  unknown: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (device.browser && device.os)
    return t('personal.me.devices.browserOnOs', {
      browser: device.browser,
      os: device.os,
    });
  return device.browser ?? device.os ?? unknown;
}
