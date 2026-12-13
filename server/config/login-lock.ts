import {
  defineAppConfig,
  envInteger,
  type AppConfigFactory,
} from '@nocobase/app-server/config';

/**
 * Sign-in lock of one account (xac-thuc/brief-dung.md, đợt 1; behaviour as ERPNext `allow_consecutive_login_attempts`
 * and `allow_login_after_fail`). After `allowConsecutiveLoginAttempts` wrong passwords in a row the account refuses
 * every sign-in for `allowLoginAfterFail` seconds. Set under `loginLock:` in config.yml; the installer changes them,
 * the Xác thực page only shows them.
 */
export interface LoginLockConfig {
  /** Wrong passwords in a row that lock the account. */
  readonly allowConsecutiveLoginAttempts: number;
  /** Seconds the account refuses sign-in once locked. */
  readonly allowLoginAfterFail: number;
}

export const LOGIN_LOCK_DEFAULTS: LoginLockConfig = {
  allowConsecutiveLoginAttempts: 5,
  allowLoginAfterFail: 300,
};

const loginLock: AppConfigFactory<LoginLockConfig> = defineAppConfig({
  defaults: LOGIN_LOCK_DEFAULTS,
  env: {
    LOGIN_LOCK_ATTEMPTS: envInteger('allowConsecutiveLoginAttempts', {
      description:
        'Wrong passwords in a row after which an account is locked for a while.',
    }),
    LOGIN_LOCK_SECONDS: envInteger('allowLoginAfterFail', {
      description: 'Seconds a locked account refuses sign-in.',
    }),
  },
  validate: (config, context) => {
    const whole = (value: unknown, max: number) =>
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= max;
    if (!whole(config.allowConsecutiveLoginAttempts, 100))
      context.error(
        'allowConsecutiveLoginAttempts',
        'Must be a whole number from 1 to 100.',
      );
    if (!whole(config.allowLoginAfterFail, 86_400))
      context.error(
        'allowLoginAfterFail',
        'Must be a whole number of seconds from 1 to 86400.',
      );
  },
});

export default loginLock;
