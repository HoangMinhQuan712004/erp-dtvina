import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { featuresServiceToken } from '../features/service.js';
import {
  etagMatches,
  readBrandLogo,
  readPublicBrand,
} from '../brand/public-brand.js';

const PublicBrandSchema = z
  .object({
    companyName: z.string(),
    hasLogo: z.boolean(),
    version: z.string().meta({
      description: 'Changes when the name or the logo does; a cache key.',
    }),
    books: z.boolean().meta({
      description:
        'Whether the installation has Kế toán (not left out by its project nor switched off): the sign-in page only talks of the books then.',
    }),
  })
  .meta({ ref: 'PublicBrand' });

/**
 * The company's brand for people who have not signed in (the sign-in page, the loading screen). PUBLIC on purpose: no
 * `auth.required()`. It answers four fields and never a row: see `server/brand/public-brand.ts`.
 */
export const publicBrandRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();

    router.get(
      '/public/brand',
      describeRoute({
        tags: ['Brand'],
        summary: 'The company name and logo version, without signing in',
        description:
          'Public. Returns only the company name, whether a logo exists and a version for caching.',
        operationId: 'publicBrandGet',
        responses: {
          '200': dataResponse(PublicBrandSchema),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const brand = await readPublicBrand(connection());
        const off = await app.container
          .resolve(featuresServiceToken)
          .closed();
        context.header('Cache-Control', 'public, no-cache');
        return context.json({
          data: { ...brand, books: !off.keys.includes('accounting') },
        });
      },
    );

    router.get(
      '/public/brandLogo',
      describeRoute({
        tags: ['Brand'],
        summary: 'The company logo as an image, without signing in',
        description:
          'Public. The stored logo decoded from its data URL, with an ETag; 304 when If-None-Match matches, 404 when there is no logo.',
        operationId: 'publicBrandLogoGet',
        responses: {
          '200': {
            description: 'The logo image.',
            content: {
              'image/png': { schema: { type: 'string', format: 'binary' } },
              'image/jpeg': { schema: { type: 'string', format: 'binary' } },
              'image/webp': { schema: { type: 'string', format: 'binary' } },
              'image/gif': { schema: { type: 'string', format: 'binary' } },
            },
          },
          '304': { description: 'The logo has not changed.' },
          '404': apiErrorResponse(404),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const logo = await readBrandLogo(connection());
        if (!logo)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'LOGO_NOT_FOUND',
            domain: 'brand',
            message: 'The company has no logo.',
          });
        const headers: Record<string, string> = {
          ETag: logo.etag,
          'Cache-Control': 'public, no-cache',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'",
        };
        if (etagMatches(context.req.header('if-none-match'), logo.etag))
          return new Response(null, { status: 304, headers });
        return new Response(new Uint8Array(logo.bytes), {
          status: 200,
          headers: {
            ...headers,
            'Content-Type': logo.contentType,
            'Content-Length': String(logo.bytes.length),
          },
        });
      },
    );

    return router;
  });
