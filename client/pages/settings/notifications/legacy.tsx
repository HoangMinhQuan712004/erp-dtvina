import type { ReactElement } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';

import { TYPES_PATH } from './model.js';

/**
 * The old "Mẫu thông báo" addresses (`/settings/notifications/templates`, `…/templates/:templateId` and the older
 * `?template=<id>`) open the matrix, or the kind's drawer: a template of the plugin directory is registered under the
 * same id as the kind it describes (server/providers/notification-settings.ts). An id with no kind opens the drawer's
 * "not found" message.
 */
export default function NotificationLegacyRedirect(): ReactElement {
  const { templateId } = useParams();
  const [query] = useSearchParams();
  const id = templateId ?? query.get('template');
  return (
    <Navigate
      replace
      to={id ? `${TYPES_PATH}/${encodeURIComponent(id)}` : TYPES_PATH}
    />
  );
}
