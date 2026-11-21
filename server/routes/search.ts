import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono } from 'hono';
import { z } from 'zod';

import {
  GLOBAL_SEARCH_PER_TYPE,
  globalSearchToken,
} from '../documents/global-search.js';
import { DOCUMENT_TONES } from '../documents/tone.js';
import { callerOf, translate } from './documents.js';

const Item = z.object({
  id: z.string(),
  number: z.string().nullable(),
  label: z.string().nullable(),
  status: z.string().nullable(),
  createdAt: z.unknown(),
});

const SearchQuery = z
  .object({
    /** Two characters at least, as the Ctrl+K palette waits for (sidebar.md, "Thời điểm tìm"). */
    q: z.string().trim().min(2).max(200),
    /** Results per type: 5 in the palette and the "Tất cả" tab. */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(GLOBAL_SEARCH_PER_TYPE)
      .optional(),
  })
  .strict();

/**
 * `GET /api/search`: the second tier of search (sidebar.md, "Tìm kiếm chung"; build-plan.md, phase 6l). The tab of one
 * type on the search page reads that type's own list (`GET /api/documents/:type/records?q=`), which pages.
 */
export const searchRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const search = () => app.container.resolve(globalSearchToken);

    router.use('/search', auth.required(), authz.middleware());

    router.get(
      '/search',
      describeRoute({
        tags: ['Documents'],
        summary: 'Search every document type and catalog',
        description:
          "Runs each type's list read with `q`, so data scopes and hidden information groups apply as in the lists; only types the caller may view and that allow global search (the default) answer, each with at most `limit` results (5) and its count up to 1 000. A type that does not answer in 500 ms is returned with `state: timeout` and no items. `exact` holds the documents numbered exactly `q` that the caller may open. Titles are translation keys.",
        operationId: 'globalSearch',
        responses: {
          '200': dataResponse(
            z.object({
              exact: z.array(
                Item.extend({ type: z.string(), tone: z.enum(DOCUMENT_TONES) }),
              ),
              groups: z.array(
                z.object({
                  type: z.string(),
                  kind: z.enum(['document', 'catalog']),
                  title: z.string(),
                  subsystem: z.string(),
                  tone: z.enum(DOCUMENT_TONES),
                  state: z.enum(['ok', 'timeout', 'error']),
                  items: z.array(Item),
                  total: z.number(),
                  totalCapped: z.boolean(),
                }),
              ),
            }),
          ),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', SearchQuery),
      async (context) => {
        const { q, limit } = context.req.valid('query');
        const result = await translate(() =>
          search().search(callerOf(context), q, limit),
        );
        return context.json({ data: result });
      },
    );

    return router;
  });
