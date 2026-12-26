import { authenticationToken } from '@nocobase/app-plugin-authentication';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { approvalServiceToken } from '../approval/service.js';
import { openNotices, withOutcomes } from '../features/inbox.js';
import { featuresServiceToken } from '../features/service.js';
import { normalizeSearch, MAX_SEARCH_LENGTH } from '../documents/search.js';

/**
 * How many of the viewer's newest messages one search reads, and how many it returns at most. A person's inbox is
 * read as one indexed query (`notification_in_app_user_idx`), so the cost does not grow with the matches; the cap bounds
 * it for an inbox that holds years of messages and is reported as `truncated`.
 */
export const INBOX_SEARCH_SCAN = 3000;
export const INBOX_SEARCH_PAGE = 50;
const MAX_WORDS = 8;

const SearchQuery = z
  .object({
    q: z.string().trim().min(1).max(MAX_SEARCH_LENGTH),
    /** How many matches were already returned. */
    offset: z.coerce.number().int().min(0).max(INBOX_SEARCH_SCAN).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

const Message = z.object({
  id: z.string(),
  deliveryId: z.string(),
  notificationId: z.string(),
  title: z.string(),
  body: z.string(),
  target: z.unknown().optional(),
  readAt: z.string().optional(),
  createdAt: z.string(),
});

interface Row {
  readonly id: string;
  readonly deliveryId: string;
  readonly notificationId: string;
  readonly title: string | null;
  readonly body: string;
  readonly target: unknown;
  readonly readAt: unknown;
  readonly createdAt: unknown;
}

const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);

function parseTarget(value: unknown): unknown {
  if (typeof value !== 'string') return value ?? undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/**
 * `GET /api/inbox/search` (docs/design/inbox-redo.md, "Tìm và lọc"): the viewer's own in-app messages whose title or
 * body holds every word of `q`, ignoring case and accents, newest first. The messages are the notification plugin's
 * (`notificationInAppItems`), which has no search of its own; this reads the viewer's rows only, taking the viewer from
 * the session, never from the request.
 */
export const inboxRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);

    router.use('/inbox/*', auth.required());

    router.get(
      '/inbox/search',
      describeRoute({
        tags: ['Inbox'],
        summary: 'Search my inbox messages',
        description:
          'My messages (never anyone else’s) whose title or body holds every word of `q`, without case or accents, newest first. Reads my newest 3 000 messages with one query and answers `offset`/`pageSize` of the matches; `meta.truncated` is true when older messages were not read.',
        operationId: 'searchInboxMessages',
        responses: {
          '200': dataResponse(
            z.object({
              items: z.array(Message),
              total: z.number(),
              truncated: z.boolean(),
            }),
          ),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('query', SearchQuery),
      async (context) => {
        const {
          q,
          offset = 0,
          pageSize = INBOX_SEARCH_PAGE,
        } = context.req.valid('query');
        // `auth.required()` answered 401 without a session; the viewer comes only from it.
        const userId = (
          context.get('auth' as never) as { user: { id: string } }
        ).user.id;
        const words = [
          ...new Set(normalizeSearch(q).split(' ').filter(Boolean)),
        ].slice(0, MAX_WORDS);
        const connection = app.container
          .resolve(databaseManagerToken)
          .connection();
        const scanned = await connection.query
          .selectFrom('notificationInAppItems')
          .select(['id', 'title', 'body', 'kind', 'target'])
          .where('userId', '=', userId)
          .orderBy('createdAt', 'desc')
          .orderBy('id', 'desc')
          .limit(INBOX_SEARCH_SCAN)
          .execute<{
            id: string;
            title: string | null;
            body: string;
            kind: string | null;
            target: unknown;
          }>();
        const finished = app.container.has(approvalServiceToken)
          ? (viewer: string, taskIds: readonly string[]) =>
              app.container
                .resolve(approvalServiceToken)
                .finishedNotices(viewer, taskIds)
          : undefined;
        // Searched as it is shown: a finished approval no longer says "Cần duyệt".
        const shown = await withOutcomes(finished, userId, scanned);
        const found = shown.filter((row) => {
          const text = normalizeSearch(`${row.title ?? ''} ${row.body}`);
          return words.every((word) => text.includes(word));
        });
        // Without those about a part that is switched off.
        const matches = await openNotices(
          connection,
          await app.container.resolve(featuresServiceToken).closed(),
          found,
        );
        const ids = matches
          .slice(offset, offset + pageSize)
          .map((row) => row.id);
        const rows = ids.length
          ? await connection.query
              .selectFrom('notificationInAppItems')
              .selectAll()
              .where('userId', '=', userId)
              .where('id', 'in', ids)
              .execute<Row>()
          : [];
        const byId = new Map(
          (await withOutcomes(finished, userId, rows)).map((row) => [
            row.id,
            row,
          ]),
        );
        const items = ids.flatMap((id) => {
          const row = byId.get(id);
          if (!row) return [];
          const target = parseTarget(row.target);
          return [
            {
              id: row.id,
              deliveryId: row.deliveryId,
              notificationId: row.notificationId,
              title: row.title ?? '',
              body: row.body,
              ...(target ? { target } : {}),
              ...(row.readAt ? { readAt: iso(row.readAt) } : {}),
              createdAt: iso(row.createdAt),
            },
          ];
        });
        return context.json({
          data: {
            items,
            total: matches.length,
            truncated: scanned.length === INBOX_SEARCH_SCAN,
          },
        });
      },
    );

    return router;
  });
