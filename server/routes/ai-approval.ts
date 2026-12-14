import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  cliRoute,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import {
  APPROVAL_FLOW_ACTION,
  approvalAiServiceToken,
  FlowAiError,
  type FlowAiCaller,
} from '../approval/ai-service.js';
import { FlowDefinitionError } from '../approval/flow.js';
import { translate as translateDocuments } from './documents.js';

const tags = ['AI approval flows'];
const DOMAIN = 'approval';
const anyData = z.record(z.string(), z.unknown());
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
// A person (session or API key) or an agent's run: the command line of an agent on a runner calls these with its run token.
const security: Record<string, string[]>[] = [
  { cookieAuth: [] },
  { apiKeyAuth: [] },
  { runToken: [] },
];

const TypeText = z
  .string()
  .min(1)
  .max(120)
  .describe(
    'Khoá loại chứng từ (vd. purchaseInvoice) hoặc tên người dùng gọi (vd. "Hoá đơn mua"); lệnh `approval types` liệt kê.',
  );
const DocumentNo = z.string().min(1).max(100).describe('Số chứng từ.');
const FlowInput = z.object({ type: TypeText }).strict();
const StatusInput = z
  .object({ type: TypeText, documentNo: DocumentNo })
  .strict();
const RouteInput = z
  .object({
    type: TypeText,
    documentNo: DocumentNo.optional(),
    values: z
      .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
      .optional()
      .describe(
        'Giá trị nhập theo tên trường điều kiện (vd. {"totalAmount": 50000000}); dùng khi chưa có chứng từ.',
      ),
    graph: z
      .record(z.string(), z.unknown())
      .optional()
      .describe(
        'Sơ đồ chưa lưu (schema 2) để tính đường đi; bỏ trống thì dùng bản đã lưu.',
      ),
  })
  .strict();
const ProposeInput = z
  .object({
    type: TypeText,
    graph: z
      .record(z.string(), z.unknown())
      .describe('TOÀN BỘ sơ đồ mới, schema 2.'),
    changes: z
      .array(z.string().min(1).max(300))
      .min(1)
      .max(30)
      .describe('Một dòng tiếng Việt cho mỗi thay đổi so với bản hiện tại.'),
  })
  .strict();
const ProposalParams = z.object({ id: z.string().min(8).max(64) }).strict();
const ProposalQuery = z.object({ type: z.string().min(1).max(120) }).strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

function callerOf(context: Context): FlowAiCaller {
  const authz = authzOf(context);
  const principal = authz.identity.principal;
  if (principal.type !== 'user')
    throw new ApiError({
      status: 'PERMISSION_DENIED',
      reason: 'USER_REQUIRED',
      domain: DOMAIN,
      message: 'Approval flows are read by people.',
    });
  return { authz, userId: principal.id };
}

/** The service's refusals as the standard API errors. */
async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await translateDocuments(work);
  } catch (caught) {
    if (caught instanceof FlowAiError)
      throw new ApiError({
        status:
          caught.kind === 'denied'
            ? 'PERMISSION_DENIED'
            : caught.kind === 'notFound'
              ? 'NOT_FOUND'
              : 'INVALID_ARGUMENT',
        reason: caught.reason,
        domain: DOMAIN,
        message: caught.message,
      });
    if (caught instanceof FlowDefinitionError)
      throw new ApiError({
        status: 'INVALID_ARGUMENT',
        reason: 'PROPOSAL_INVALID',
        domain: DOMAIN,
        message: `${caught.field}: ${caught.message}`,
      });
    throw caught;
  }
}

/**
 * `POST /api/ai/approval/<what>`: the approval flows as commands of the application's command line (`erp2 approval …`), for an
 * AI agent on a runner. The same answers as the chat tools of the application's own model agent
 * (`server/agents/approval-provider.ts`), through the same service (`server/approval/ai-service.ts`), with the rights of the
 * person the agent works for. **Nothing saves a flow**: `approval propose` keeps the checked proposal for two hours and answers
 * the page that shows it (`/settings/process/definitions/<type>?proposal=<id>`); the person presses "Lưu luồng" there.
 * `GET /api/ai/approval/proposals/:id` is that page's read: session only, never a run key, only the person it was made for.
 * (`.agents/rules/approval.md`, "AI in the flow page").
 */
export const aiApprovalRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const service = () => app.container.resolve(approvalAiServiceToken);
    // Every command route takes `auth.required({ scopedKeys: true })`: a run on a runner calls with its run credential, which the
    // authentication plugin counts as a scoped key (see `ai-reports.ts`). Accepting it is safe: `authz.middleware()` carries the
    // key's scope and the service checks the person's own rights on every call.

    router.get(
      '/ai/approval/types',
      auth.required({ scopedKeys: true }),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Document types with an approval flow',
        description:
          'Key and name of each document type, so a name the person says ("Hoá đơn mua") becomes the key. Needs `settings:process` read.',
        operationId: 'aiApprovalTypes',
        security,
        ...cliRoute({
          command: 'approval types',
          action: APPROVAL_FLOW_ACTION,
          identities: ['person', 'run'],
        }),
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) =>
        context.json({
          data: await translate(() => service().types(callerOf(context))),
        }),
    );

    router.post(
      '/ai/approval/flow',
      auth.required({ scopedKeys: true }),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Read the saved approval flow of a document type',
        description:
          'The saved diagram (schema 2), the fields a condition may read, the roles of the company and who holds each today, the checker findings. Needs `settings:process` read.',
        operationId: 'aiApprovalFlow',
        security,
        ...cliRoute({
          command: 'approval flow',
          args: ['type'],
          action: APPROVAL_FLOW_ACTION,
          identities: ['person', 'run'],
        }),
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', FlowInput),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().read(callerOf(context), context.req.valid('json').type),
          ),
        }),
    );

    router.post(
      '/ai/approval/route',
      auth.required({ scopedKeys: true }),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The path a document or a set of values takes through a flow',
        description:
          'Which branch is chosen and who approves each step today, with the delegate named. By `documentNo` only for a document the person may view (else "không có quyền xem chứng từ này"); or by `values` (a sample). With `graph` it is computed on an unsaved diagram. Needs `settings:process` read.',
        operationId: 'aiApprovalRoute',
        security,
        ...cliRoute({
          command: 'approval route',
          bodyFile: 'file',
          action: APPROVAL_FLOW_ACTION,
          identities: ['person', 'run'],
          examples: ['approval route --file sample.json'],
        }),
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', RouteInput),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().route(callerOf(context), context.req.valid('json')),
          ),
        }),
    );

    router.post(
      '/ai/approval/status',
      auth.required({ scopedKeys: true }),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Where a document is in its approval',
        description:
          'The step waiting, who, for how long, the due time, the follow-up actions that failed. Only for a document the person may view. Needs `settings:process` read.',
        operationId: 'aiApprovalStatus',
        security,
        ...cliRoute({
          command: 'approval status',
          args: ['type', 'documentNo'],
          action: APPROVAL_FLOW_ACTION,
          identities: ['person', 'run'],
        }),
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', StatusInput),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().runStatus(callerOf(context), context.req.valid('json')),
          ),
        }),
    );

    router.post(
      '/ai/approval/propose',
      auth.required({ scopedKeys: true }),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Propose a new approval flow, saving nothing',
        description:
          'The whole new diagram (schema 2) and one line per change. It is normalised and checked as a save would (an unknown role or field is refused: ask the person), then kept for two hours for the person who asked. Answers `path`, the page that puts it on the diagram; the person presses "Lưu luồng" there. Needs `approvalFlows` AND the permission to use the assistant.',
        operationId: 'aiApprovalPropose',
        security,
        ...cliRoute({
          command: 'approval propose',
          bodyFile: 'file',
          action: APPROVAL_FLOW_ACTION,
          identities: ['person', 'run'],
          examples: ['approval propose --file proposal.json'],
        }),
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ProposeInput),
      async (context) => {
        const made = await translate(() =>
          service().proposeForPage(
            callerOf(context),
            context.req.valid('json'),
          ),
        );
        return context.json({
          data: {
            ...made,
            errors: made.issues.filter((issue) => issue.level === 'error')
              .length,
            warnings: made.issues.filter((issue) => issue.level !== 'error')
              .length,
          },
        });
      },
    );

    // The flow page's own read, not a command: a session only (no run key), and only the person it was made for.
    router.get(
      '/ai/approval/proposals/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Open an AI proposal on the flow page',
        description:
          'The proposal `id` that `approval propose` answered, for the person it was made for and the document type `type`, until it expires (two hours). Anything else answers 404 `PROPOSAL_NOT_FOUND`. Needs `settings:process` read.',
        operationId: 'aiApprovalProposal',
        security: [{ cookieAuth: [] }, { apiKeyAuth: [] }],
        ...cliRoute(false),
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', ProposalParams),
      apiValidator('query', ProposalQuery),
      async (context) =>
        context.json({
          data: await translate(() =>
            service().openProposal(
              callerOf(context),
              context.req.valid('query').type,
              context.req.valid('param').id,
            ),
          ),
        }),
    );

    return router;
  });
