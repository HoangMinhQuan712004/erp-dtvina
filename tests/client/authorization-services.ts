import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';

/** Registers the authorization client a page that asks `useDocumentCan` needs (the `services` option of `renderWithApp`). */
export function authorizationServices(app: ClientApplication): void {
  app.container.singleton(
    authorizationClientToken,
    (resolver) => new AuthorizationClient(resolver.resolve(apiClientToken)),
  );
}
