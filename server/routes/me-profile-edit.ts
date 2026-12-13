import { authenticationToken } from '@nocobase/app-plugin-authentication';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { databaseManagerToken } from '@nocobase/db';
import { createHash } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { auditServiceToken } from '../audit/service.js';

/** The longest name a person may give themselves; the `user.name` column holds 255. */
export const NAME_MAX = 120;
/**
 * The largest avatar the server keeps, in bytes of the picture itself. The browser first scales a chosen picture down to
 * 256 px and re-encodes it (a few KB), so a real avatar is far under this; the limit is what a hand-made request may
 * not pass. The picture itself lives on the Drive (`avatars/<user>/<hash>.<ext>`); `user.image` holds only a short URL
 * to `GET /me/avatars/:id`, because the session and every user list carry `user.image` and must stay small.
 */
export const AVATAR_MAX_BYTES = 96 * 1024;

const SIGNATURES: Readonly<Record<string, (bytes: Uint8Array) => boolean>> = {
  'image/png': (b) =>
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) =>
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50,
};

const DATA_URL =
  /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/u;

const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};
const TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

interface DecodedAvatar {
  readonly bytes: Buffer;
  readonly ext: string;
  /** First 16 hex characters of the SHA-256 of the bytes: names the stored object and versions the URL. */
  readonly hash: string;
}

/**
 * Checks and decodes an avatar data URL: only PNG, JPEG or WebP, the bytes must start with that type's signature (the
 * declared type is not trusted), and the picture must not pass `AVATAR_MAX_BYTES`. Answers the reason it is refused or
 * the decoded picture.
 */
function decodeAvatar(value: string): DecodedAvatar | 'TYPE' | 'SIZE' {
  const match = DATA_URL.exec(value);
  if (!match) return 'TYPE';
  // 4 base64 characters carry 3 bytes: refuse by length before decoding anything.
  if ((match[2].length * 3) / 4 > AVATAR_MAX_BYTES + 3) return 'SIZE';
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > AVATAR_MAX_BYTES) return 'SIZE';
  if (!SIGNATURES[match[1]](bytes)) return 'TYPE';
  return {
    bytes,
    ext: EXTENSIONS[match[1]],
    hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16),
  };
}

/** Why an avatar data URL is refused (`TYPE`, `SIZE`), or null when it is acceptable. */
export function avatarProblem(value: string): 'TYPE' | 'SIZE' | null {
  const decoded = decodeAvatar(value);
  return typeof decoded === 'string' ? decoded : null;
}

const objectKey = (user: string, hash: string, ext: string): string =>
  `avatars/${user}/${hash}.${ext}`;

/** The `v` of a stored avatar URL: `<hash>.<ext>`. */
const VERSION_OF = /[?&]v=([0-9a-f]{16})\.(png|jpg|webp)$/u;

const Body = z
  .object({
    /** `GET /me/profile`'s `version` of the record the person edited: a stale one answers 409. */
    version: z.string().min(1).max(40),
    /** The new name; trimmed, 1 to `NAME_MAX` characters. */
    name: z.string().trim().min(1).max(NAME_MAX).optional(),
    /** A new picture as a data URL, or `null` to go back to the initials. */
    image: z
      .string()
      .max(AVATAR_MAX_BYTES * 8)
      .nullable()
      .optional(),
  })
  .strict();

const Result = z.object({
  name: z.string(),
  image: z.string().nullable(),
  version: z.string(),
});

const userOf = (context: Context): string => {
  const id = (context.var as { auth?: { user?: { id?: unknown } } }).auth?.user
    ?.id;
  if (typeof id !== 'string')
    throw new ApiError({
      status: 'UNAUTHENTICATED',
      reason: 'SESSION_REQUIRED',
      domain: 'meProfile',
      message: 'Sign in to change your profile.',
    });
  return id;
};

const isoOf = (value: unknown): string =>
  (value instanceof Date ? value : new Date(value as string)).toISOString();

/**
 * `PATCH /api/me/profile`: the caller edits their own name and picture. No route takes a user id, so nobody changes
 * another person's record; email, username, roles and units are not in the body (`.strict()` refuses them) because
 * the administrator owns them. The Users plugin offers no self-edit, so this route is the application's own.
 *
 * Optimistic lock: `version` is the record's `updatedAt` as `GET /me/profile` returned it. The update is one
 * statement guarded by that value, so two tabs saving the same version cannot both win: the second answers 409
 * `VERSION_CONFLICT` and the client reloads. Every change is written to the audit trail (`user.profileUpdate`, in the
 * Users module of System settings).
 */
export const meProfileEditRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const database = app.container.resolve(databaseManagerToken);
    router.use('/me/profile', auth.required());

    router.patch(
      '/me/profile',
      describeRoute({
        tags: ['Account'],
        summary: "Change the caller's own name and picture",
        description:
          '`version` is required and must be the `version` of `GET /api/me/profile`. `name` is 1 to 120 characters; `image` is a PNG, JPEG or WebP data URL of at most 96 KB (the browser scales it to 256 px first), or `null` to remove it. Any other field is refused with 400. A stale `version` answers 409 `VERSION_CONFLICT`.',
        operationId: 'updateMyProfile',
        responses: {
          '200': dataResponse(Result),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '409': apiErrorResponse(409),
          '413': apiErrorResponse(413),
          '500': apiErrorResponse(500),
        },
      }),
      apiValidator('json', Body),
      async (context) => {
        const me = userOf(context);
        const body = context.req.valid('json');
        let decoded: DecodedAvatar | undefined;
        if (body.image) {
          const result = decodeAvatar(body.image);
          const problem = typeof result === 'string' ? result : null;
          if (typeof result !== 'string') decoded = result;
          if (problem === 'SIZE')
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'IMAGE_TOO_LARGE',
              domain: 'meProfile',
              httpStatus: 413,
              message: `The picture is larger than ${AVATAR_MAX_BYTES / 1024} KB.`,
              metadata: { maxKb: String(AVATAR_MAX_BYTES / 1024) },
            });
          if (problem === 'TYPE')
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'IMAGE_TYPE_NOT_ALLOWED',
              domain: 'meProfile',
              httpStatus: 415,
              message: 'Only PNG, JPEG and WebP pictures are accepted.',
            });
        }
        if (body.name === undefined && body.image === undefined)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'NOTHING_TO_CHANGE',
            domain: 'meProfile',
            message: 'Send a name or an image.',
          });
        const drive = app.container.resolve(driveManagerToken);
        const base = app.publicBasePath.replace(/\/$/u, '');
        // The picture is written first, under a name made of its own hash: a save that then loses the race or fails
        // leaves an unreferenced object, never a URL that points at nothing.
        let imageUrl: string | null | undefined;
        if (decoded) {
          await drive
            .use()
            .put(objectKey(me, decoded.hash, decoded.ext), decoded.bytes);
          imageUrl = `${base}/api/me/avatars/${encodeURIComponent(me)}?v=${decoded.hash}.${decoded.ext}`;
        } else if (body.image === null) imageUrl = null;
        const connection = database.connection();
        const result = await connection.transaction(async (tx) => {
          const before = await tx.query
            .selectFrom('user')
            .select(['name', 'image', 'updatedAt'])
            .where('id', '=', me)
            .where('deletedAt', 'is', null)
            .executeTakeFirst<{
              name: string;
              image: string | null;
              updatedAt: unknown;
            }>();
          if (!before)
            throw new ApiError({
              status: 'NOT_FOUND',
              reason: 'USER_NOT_FOUND',
              domain: 'meProfile',
              message: 'The account no longer exists.',
            });
          const version = isoOf(before.updatedAt);
          const stale = (): never => {
            throw new ApiError({
              status: 'ABORTED',
              reason: 'VERSION_CONFLICT',
              domain: 'meProfile',
              message:
                'The profile changed since it was loaded. Reload it and try again.',
            });
          };
          if (version !== body.version) stale();
          const name = body.name ?? before.name;
          const image = imageUrl === undefined ? before.image : imageUrl;
          const fields: Record<string, { from: unknown; to: unknown }> = {};
          if (name !== before.name)
            fields.name = { from: before.name, to: name };
          if (image !== before.image)
            fields.image = {
              from: before.image ? 'set' : null,
              to: image ? 'set' : null,
            };
          if (Object.keys(fields).length === 0)
            return {
              name,
              image,
              version,
              changed: false,
              previousImage: before.image,
            };
          const now = new Date();
          // Guarded twice: the version read above refuses a stale tab, and this statement matches only while the two
          // fields it writes still hold what was read, so a save that slipped in between (another process, another
          // connection) matches no row and answers 409 instead of being overwritten. `updatedAt` is not in the
          // condition: its stored text and the value read back are not guaranteed to compare equal on every database.
          const guard = tx.query
            .updateTable('user')
            .set({ name, image, updatedAt: now })
            .where('id', '=', me)
            .where('name', '=', before.name);
          const changed = await (
            before.image === null
              ? guard.where('image', 'is', null)
              : guard.where('image', '=', before.image)
          ).execute();
          // `execute()` answers one result per statement; its count is `numUpdatedRows` (kysely) or `numAffectedRows`.
          const outcome = (Array.isArray(changed) ? changed[0] : changed) as
            { numUpdatedRows?: unknown; numAffectedRows?: unknown } | undefined;
          const touched = outcome?.numUpdatedRows ?? outcome?.numAffectedRows;
          // A driver that reports no count cannot say; only an explicit zero is a lost race.
          if (touched !== undefined && Number(touched) === 0) stale();
          await (() => {
            try {
              return app.container.resolve(auditServiceToken);
            } catch {
              return undefined;
            }
          })()?.record(tx, {
            category: 'admin',
            action: 'user.profileUpdate',
            actor: { type: 'user', id: me },
            objectType: 'user',
            objectId: me,
            objectLabel: name,
            changes: { fields },
          });
          return {
            name,
            image,
            version: now.toISOString(),
            changed: true,
            previousImage: before.image,
          };
        });
        if (result.changed && result.previousImage !== result.image) {
          // The old picture is no longer referenced; a failed delete only leaves a small orphan.
          const old = VERSION_OF.exec(result.previousImage ?? '');
          if (old)
            await drive
              .use()
              .delete(objectKey(me, old[1], old[2]))
              .catch(() => undefined);
        }
        if (!result.changed)
          return context.json({
            data: {
              name: result.name,
              image: result.image,
              version: result.version,
            },
          });
        // Better Auth keeps a copy of the user inside every session (secondary storage): write the same values through
        // its own adapter so each of the person's sessions shows the new name and picture at once, not at the next
        // sign-in. This second write only repeats the values; it moves `updatedAt` once more, so the version is read
        // again for the answer.
        const adapter = (await auth.administrationContext()) as unknown as {
          internalAdapter: {
            updateUser(
              id: string,
              data: { name: string; image: string | null },
            ): Promise<unknown>;
          };
        };
        await adapter.internalAdapter.updateUser(me, {
          name: result.name,
          image: result.image,
        });
        const fresh = await database
          .connection()
          .query.selectFrom('user')
          .select(['updatedAt'])
          .where('id', '=', me)
          .executeTakeFirst<{ updatedAt: unknown }>();
        return context.json({
          data: {
            name: result.name,
            image: result.image,
            version: fresh ? isoOf(fresh.updatedAt) : result.version,
          },
        });
      },
    );

    router.use('/me/avatars/:id', auth.required());
    router.get(
      '/me/avatars/:id',
      describeRoute({
        tags: ['Account'],
        summary: "A person's picture",
        description:
          'Any signed-in person may read it. The answer carries an `ETag` and a day of private caching; the address carries `v`, which changes with the picture. 404 when the person has no stored picture.',
        operationId: 'getAvatar',
        responses: {
          '200': { description: 'The picture (PNG, JPEG or WebP).' },
          '304': { description: 'The cached copy is current.' },
          '401': apiErrorResponse(401),
          '404': apiErrorResponse(404),
          '500': apiErrorResponse(500),
        },
      }),
      async (context) => {
        const id = context.req.param('id');
        const missing = new ApiError({
          status: 'NOT_FOUND',
          reason: 'AVATAR_NOT_FOUND',
          domain: 'meProfile',
          message: 'This person has no picture.',
        });
        const row = await database
          .connection()
          .query.selectFrom('user')
          .select(['image'])
          .where('id', '=', id)
          .executeTakeFirst<{ image: string | null }>();
        const found = VERSION_OF.exec(row?.image ?? '');
        if (!found) throw missing;
        const etag = `"${found[1]}"`;
        const headers = {
          ETag: etag,
          'Cache-Control': 'private, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        };
        const given = context.req.header('if-none-match');
        if (
          given &&
          given
            .split(',')
            .map((tag) => tag.trim().replace(/^W\//u, ''))
            .some((tag) => tag === etag || tag === '*')
        )
          return new Response(null, { status: 304, headers });
        const disk = app.container.resolve(driveManagerToken).use();
        const key = objectKey(id, found[1], found[2]);
        if (!(await disk.exists(key).catch(() => false))) throw missing;
        const bytes = await disk.getBytes(key);
        return new Response(Buffer.from(bytes), {
          status: 200,
          headers: {
            ...headers,
            'Content-Type': TYPES[found[2]],
            'Content-Length': String(bytes.length),
          },
        });
      },
    );

    return router;
  });
