import type { SystemCheck } from '#hooks/use-system-status';

export const AUTH_SETTINGS_PATH = '/authentication/settings';

export interface Origin {
  readonly path: string;
  readonly source: string;
}
export interface Valued<T> {
  readonly value: T;
  readonly origin: Origin;
}
interface Text {
  readonly key: string;
  readonly ns?: string;
  readonly defaultValue?: string;
}
export interface Method {
  readonly id: string;
  readonly title: Text;
  readonly description: Text;
  readonly config: string;
  readonly status: 'enabled' | 'notConfigured';
  readonly origin?: Origin;
  readonly signInEntry: boolean;
  readonly guide?: string;
}

/** `GET /api/authentication/settings`, only what this screen reads (pinned by the contract tests). */
export interface AuthSettings {
  readonly issues: readonly { readonly code: string; readonly path?: string }[];
  readonly methods: readonly Method[];
  readonly signInPage: {
    readonly password: boolean;
    readonly signUp: boolean;
    readonly forgotPassword: boolean;
  };
  readonly registration: {
    readonly selfSignUp: Valued<boolean>;
    readonly autoSignIn: Valued<boolean>;
    readonly requireEmailVerification: Valued<boolean>;
  };
  readonly password: {
    readonly minLength: Valued<number>;
    readonly maxLength: Valued<number>;
    readonly username: {
      readonly minLength: number;
      readonly maxLength: number;
    };
  };
  readonly passwordReset: {
    readonly available: boolean;
    readonly passwordSignIn: boolean;
    readonly enabled: Valued<boolean | null>;
    readonly customSender: boolean;
    readonly sender: {
      readonly kind: string;
      readonly mailer?: string;
      readonly configured: boolean;
      readonly origin: Origin;
    };
    readonly publicOrigin: boolean;
  };
  readonly session: {
    readonly expiresIn: Valued<number>;
    readonly updateAge: Valued<number>;
    readonly storage: Valued<string>;
    readonly cookie: {
      readonly secure: boolean;
      readonly sameSite: string;
      readonly httpOnly: boolean;
    };
  };
  readonly security: {
    readonly rateLimit: { readonly enabled: boolean };
  };
}

/** The route of a sign-in method's "how to turn it on" guide, which stays the plugin's page. */
export const GUIDE_PATHS: Readonly<Record<string, string>> = {
  sso: '/settings/authentication/sso',
  twoFactor: '/settings/authentication/two-factor',
  passkey: '/settings/authentication/passkey',
};

export type ConditionKey = 'enabled' | 'sender' | 'origin';
export type ConditionState = 'yes' | 'missing' | 'doubt';

export interface Condition {
  readonly key: ConditionKey;
  readonly state: ConditionState;
  /** Why the sender is in doubt: the app's own mail check found no working mail setup, or only failures. */
  readonly why?: 'notConfigured' | 'allFailed';
}

/**
 * The three things password recovery needs. The sender line is the plugin's flag ("a mail service is named") checked
 * against what the application itself measures about mail (the `email` check of Tình trạng hệ thống: an email channel
 * with a filled-in mail service, and whether mail really went out), because the plugin's flag alone only says a name was
 * written down. Without the status (a viewer who may not read it) the plugin's word stands and the line says so.
 */
export function conditionsOf(
  settings: AuthSettings,
  email: SystemCheck | undefined,
): readonly Condition[] {
  const reset = settings.passwordReset;
  const sender: Condition = !reset.sender.configured
    ? { key: 'sender', state: 'missing' }
    : email?.code === 'notConfigured'
      ? { key: 'sender', state: 'doubt', why: 'notConfigured' }
      : email?.code === 'allFailed'
        ? { key: 'sender', state: 'doubt', why: 'allFailed' }
        : { key: 'sender', state: 'yes' };
  return [
    { key: 'enabled', state: reset.enabled.value === true ? 'yes' : 'missing' },
    sender,
    { key: 'origin', state: reset.publicOrigin ? 'yes' : 'missing' },
  ];
}

/** Recovery is off for a reason the page can name: the person has to be told, with what to do. */
export function recoveryBroken(settings: AuthSettings): boolean {
  return (
    settings.passwordReset.passwordSignIn && !settings.passwordReset.available
  );
}

/** "emailAndPassword · username()" read as separate pieces, never with the dot between them. */
export function configPieces(config: string): string {
  return config.split(' · ').join(', ');
}

export function daysOf(seconds: number): number {
  return Math.round(seconds / 86_400);
}
