import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import type { ClientApplication } from '@nocobase/app-client';
import type { ReactElement, ReactNode } from 'react';

/**
 * The session a signed-in page reads (`useAuthentication`: the record page's "Assign to" dialog reads who the person is). Wrap the
 * tree in `SignedIn` and pass `signedInServices` as (or inside) the `services` option of `renderWithApp`.
 */
export function SignedIn({ children }: { children: ReactNode }): ReactElement {
  return <AuthenticationProvider>{children}</AuthenticationProvider>;
}

export function signedInServices(app: ClientApplication): void {
  app.container.instance(authenticationClientToken, {
    getSession: async () => ({
      data: { user: { id: 'user-1' }, session: { id: 'session-1' } },
    }),
  } as never);
}
