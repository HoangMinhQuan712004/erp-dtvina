/**
 * The single sign-on providers the sign-in page draws a button for, by Better Auth provider id. Empty today: no
 * provider is configured on the server (`auth.socialProviders` in `config.yml`), and the server offers no public list
 * a signed-out page could ask, so the page cannot find out by itself. Add `'google'` here in the same change that
 * configures it, and the "Sign in with Google" button appears (owner, 2026-12-12: it shows only when configured).
 */
export const SIGN_IN_PROVIDERS: readonly string[] = [];
