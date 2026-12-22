import { envStrings, type AppConfigFactory } from '@nocobase/app-server/config';
import { apiKey } from '@nocobase/app-plugin-api-keys/server';
import {
  defineAuthConfig,
  type AuthConfig,
} from '@nocobase/app-plugin-authentication/server';
import { loginLockPlugin } from '../users/login-lock.js';
import { bearer, deviceAuthorization, username } from 'better-auth/plugins';

/**
 * The command-line clients that may sign in through the browser (`deviceAuthorization()`): `nocobase-cli`, the id
 * `@nocobase/app-cli-client` sends unless a branded CLI names its own, and `erp2-cli`, the id of this application's own
 * command line (`nocobase.cli.auth.clientId` in package.json, served to runners; .agents/rules/agents.md). Add the id
 * of any other CLI that should sign in.
 */
const CLI_CLIENT_IDS: readonly string[] = ['nocobase-cli', 'erp2-cli'];

// Select a named sender with passwordReset.mailer; defineAuthConfig retains AUTH_EMAIL_* for legacy inline senders.
// Automatic recovery requires passwordReset.enabled: true; leave the switch absent for custom callback compatibility.
const auth: AppConfigFactory<AuthConfig> = defineAuthConfig({
  // Behind a reverse proxy the application sees the proxy's address, not the person's. AUTH_TRUSTED_PROXIES lists the
  // proxies (comma-separated addresses or CIDR ranges) whose X-Forwarded-For is believed: password-reset limits and
  // session addresses then count each person on their own. Empty by default: nobody is trusted, so a forwarded header
  // can never choose the address a limit is counted under. Docker deployments set it to the compose network
  // (docs: .agents/rules/build-and-deploy.md, "Client address behind the proxy").
  env: {
    AUTH_TRUSTED_PROXIES: envStrings('advanced.ipAddress.trustedProxies', ',', {
      description:
        'Addresses or CIDR ranges of the reverse proxies whose X-Forwarded-For header is trusted; empty trusts none.',
    }),
  },
  defaults: {
    // Application change (owner order 2026-12-09): the name a person reads in the password-reset e-mail subject and in an
    // authenticator app (two-factor issuer) is "Quốc Thắng ERP"; the plugin's own default is "NocoBase3".
    appName: 'Quốc Thắng ERP',
    plugins: [
      username({ displayUsername: false }),
      apiKey(),
      // A CLI signs in through the browser (RFC 8628): it shows a code the person approves on `/device`, below the
      // application's base path, and receives a session token it sends as `Authorization: Bearer` (`bearer()`).
      deviceAuthorization({
        verificationUri: '/device',
        expiresIn: '10m',
        interval: '5s',
        validateClient: (clientId) => CLI_CLIENT_IDS.includes(clientId),
      }),
      bearer(),
      // Application change (xac-thuc/brief-dung.md, đợt 1): a wrong password is counted per account and a locked account
      // refuses sign-in for a while; the flag "password still the one an administrator set" is cleared here. A Better
      // Auth plugin, so the Authentication plugin stays untouched. server/users/login-lock.ts.
      loginLockPlugin(),
    ],
    // Application change (docs/design/platform.md, "Bảo mật"): no self-registration; administrators create accounts.
    emailAndPassword: { enabled: true, autoSignIn: true, disableSignUp: true },
    // Application change (owner, 2026-12-13): the sign-in page's box says "Giữ đăng nhập 30 ngày", so a remembered
    // session lasts 30 days (Better Auth's default is 7). An unticked box gives a browser-session cookie instead.
    session: { storeSessionInDatabase: true, expiresIn: 60 * 60 * 24 * 30 },
    account: { encryptOAuthTokens: true },
  },
});

export default auth;
