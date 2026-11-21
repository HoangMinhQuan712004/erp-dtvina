import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import { organizationServiceToken } from '../organization/service.js';
import { ORG_SETTINGS } from '../providers/organization.js';
import {
  CODE_MAX_LENGTH,
  CODE_RULE,
  codeFromName,
  codeProblem,
  uniqueCode,
} from '../shared/codes.js';

/**
 * `/api/erp/codes/*`: the shared code rule for unit codes and role keys (UX review 2026-11-21, F9). A suggestion from a
 * name is made here, so the page and the server strip accents the same way; a check says what is wrong with a code
 * and whether it is taken. Neither ever rewrites what the person typed.
 */
const KIND_PERMISSION = {
  unit: {
    resource: { type: 'settings', id: ORG_SETTINGS.id },
    action: 'update',
  },
  role: {
    resource: { type: 'settings', id: 'authorization.permission-sets' },
    action: 'create',
  },
} as const;

const Kind = z.enum(['unit', 'role']);
const SuggestQuery = z
  .object({ kind: Kind, name: z.string().max(500) })
  .strict();
const CheckQuery = z.object({ kind: Kind, code: z.string().max(500) }).strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '500': apiErrorResponse(500),
};

export const codeRoutes: AppApiRouteContribution<Application> = defineApiRoutes(
  (app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const organization = () => app.container.resolve(organizationServiceToken);

    /** The permission to create a code of this kind; checked before the input, from the raw query. */
    const allowed = createMiddleware(async (context, next) => {
      const kind = Kind.safeParse(context.req.query('kind'));
      const permission = KIND_PERMISSION[kind.success ? kind.data : 'unit'];
      await authzOf(context).require(permission);
      await next();
    });

    /** Whether a code is in use, ignoring case (unit codes are unique ignoring case; role keys are lower case). */
    const takenSet = async (kind: 'unit' | 'role'): Promise<Set<string>> => {
      if (kind === 'unit')
        return new Set(
          [...(await organization().snapshot()).units.keys()].map((id) =>
            id.toLowerCase(),
          ),
        );
      return new Set(
        (await authz.permissionSets.list()).map((set) => set.key.toLowerCase()),
      );
    };

    router.use('/erp/codes/*', auth.required(), authz.middleware());

    router.get(
      '/erp/codes/suggest',
      allowed,
      describeRoute({
        tags: ['Codes'],
        summary: 'Suggest a unit code or role key from a name',
        description: `Without accents ("đ" as "d"), lower case, other characters as one hyphen, at most ${CODE_MAX_LENGTH} characters, with -2, -3… when taken. Empty when the name has no letter or digit. The rule: ${CODE_RULE} Unit codes need \`settings:org.units\` update; role keys the Roles create permission.`,
        operationId: 'suggestErpCode',
        responses: {
          '200': dataResponse(z.object({ code: z.string(), rule: z.string() })),
          ...errors,
        },
      }),
      apiValidator('query', SuggestQuery),
      async (context) => {
        const { kind, name } = context.req.valid('query');
        const base = codeFromName(name);
        const taken = await takenSet(kind);
        return context.json({
          data: {
            code: base ? uniqueCode(base, (code) => taken.has(code)) : '',
            rule: CODE_RULE,
          },
        });
      },
    );

    router.get(
      '/erp/codes/check',
      allowed,
      describeRoute({
        tags: ['Codes'],
        summary:
          'Check a unit code or role key against the rule and the codes in use',
        description:
          '`problem` is `EMPTY`, `TOO_LONG`, `BAD_START` or `BAD_CHARACTERS` (with each character not accepted in `characters`), null when the code follows the rule; `taken` says whether a unit or role already has it, ignoring case.',
        operationId: 'checkErpCode',
        responses: {
          '200': dataResponse(
            z.object({
              valid: z.boolean(),
              problem: z.string().nullable(),
              characters: z.array(z.string()),
              taken: z.boolean(),
              rule: z.string(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', CheckQuery),
      async (context) => {
        const { kind, code } = context.req.valid('query');
        const problem = codeProblem(code);
        const taken = (await takenSet(kind)).has(code.toLowerCase());
        return context.json({
          data: {
            valid: !problem && !taken,
            problem: problem?.problem ?? null,
            characters: problem?.characters ?? [],
            taken,
            rule: CODE_RULE,
          },
        });
      },
    );

    return router;
  },
);
