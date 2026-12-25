import type { MyDevice } from './auth-util.js';

const BROWSERS = /chrome|chromium|firefox|safari|edge|opera|samsung/iu;

/** "iOS 18.7" is "iOS", "Windows 10/11" is "Windows": a person knows the machine, not its version. */
const unversioned = (name: string): string =>
  name.replace(/\s+\d[\d./]*$/u, '');

/** A sign-in that is not a browser a person sits at (a script, "Node.js"). */
export const isProgram = (browser: string | null): boolean =>
  browser !== null && !BROWSERS.test(browser);

/** "Firefox trên Windows", from a device's browser and system. */
export function deviceName(
  device: Pick<MyDevice, 'browser' | 'os'>,
  unknown: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (isProgram(device.browser)) return t('personal.me.safety.program');
  const browser = device.browser && unversioned(device.browser);
  const os = device.os && unversioned(device.os);
  if (browser && os)
    return t('personal.me.devices.browserOnOs', { browser, os });
  return browser ?? os ?? unknown;
}
