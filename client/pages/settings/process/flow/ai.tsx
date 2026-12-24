/* eslint-disable react-refresh/only-export-components -- the hooks and the box of one feature live together, as in the other flow files */
import { cssZoom } from '#lib/css-zoom';
import type {
  FlowGraph,
  FlowIssue,
  FlowNode,
  Place,
} from '@erp2/approval-graph';
import { createUuid } from '@nocobase/app-client';
import { useAgentContext } from '@nocobase/app-plugin-agents/client';
import {
  useChatPanel,
  uiItemKey,
  useChatSources,
  useChatUIContextSource,
} from '@nocobase/app-plugin-agents/client/chat';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Sparkles } from 'lucide-react';
import { useLocation } from 'react-router';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import {
  publishFlowPage,
  retireFlowPage,
} from '../../../../agents/approval-bridge.js';
import { Button } from '#components/ui/button';
import { Textarea } from '#components/ui/textarea';
import { useListData } from '#hooks/use-list-data';

import type { Describe } from './canvas.js';
import type { Draft, useFlowApi } from './data.js';
import { stepNumbers } from './model.js';

/**
 * The AI doors of the flow page (docs/design/luong-duyet-dag.md, 5b.1, 5b.2, 5b.5): who sees them, what the page tells the
 * chat panel about itself, and the box where a sentence is typed. No door is drawn disabled: a person without the right,
 * or an application with no chat model, simply does not see it (mock-v2 05, 19).
 */

/** The size the browser snapshot may have (the plugin's own limit is 64 KiB of JSON; this stays a little under it). */
const SNAPSHOT_LIMIT = 60_000;

/** One row of `GET agents/models` (chat models by default): an enabled service with at least one model. */
interface ModelService {
  readonly name: string;
  readonly models: readonly { readonly value: string }[];
}

/** One row of `GET agents/chatAgents`: an agent this person may chat with, and whether it can answer now. */
interface ChatAgentRow {
  readonly id: string;
  readonly availability?: { readonly online?: boolean };
}

/**
 * Which doors are open and which way they go. A door needs "Dùng trợ lý AI" and the panel, and at least one place to run: the
 * application's model service (`model`), or an agent on a runner this person may chat with that is online now (`runner`,
 * from the plugin's own list `GET agents/chatAgents`, which already applies each agent's `chatRoles` and says whether it can
 * answer). `ask` says the chat may be used with either (the ✦ button of the header is the one door; the page only gives it its draft); `build` (the sentence box of an empty page and "Tả bằng lời…" of a "+")
 * also needs the right to edit flows. With a model service "Tả bằng lời" asks the model through the server; with only a runner it
 * opens the chat with the sentence in the composer for that agent (`runnerAgentId`). All false while still loading.
 */
export function useFlowAiDoor(canEdit: boolean): {
  readonly ask: boolean;
  readonly build: boolean;
  readonly model: boolean;
  readonly runnerAgentId: string | null;
} {
  const mayChat = useCan({
    resource: { type: 'settings', id: 'erp.assistant' },
    action: 'use',
  }).can;
  const panel = useChatPanel();
  const active = mayChat && panel.available;
  // The plugin has no "default models" route; its rule for the model used now (effectiveChat) is the set default, else the
  // first chat model offered, so "a chat model exists" is "some enabled service offers one" (agents/models lists only those).
  const models = useListData<{ data: readonly ModelService[] }>(
    'agents/models',
    { active },
  );
  const agents = useListData<{ data: readonly ChatAgentRow[] }>(
    'agents/chatAgents',
    { active },
  );
  const model =
    active &&
    Boolean(models.data?.data.some((service) => service.models.length > 0));
  const runnerAgentId =
    (active &&
      agents.data?.data.find(
        (agent) => agent.id !== 'online' && agent.availability?.online === true,
      )?.id) ||
    null;
  const ask = model || runnerAgentId !== null;
  return { ask, build: ask && canEdit, model, runnerAgentId };
}

/** The line a "+" sends with the sentence: where on the diagram the person wants it. */
export function placeText(
  graph: FlowGraph,
  place: Place,
  describe: Describe,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const byId = new Map<string, FlowNode>(
    graph.nodes.map((node) => [node.id, node]),
  );
  const node = byId.get(place.from);
  if (!node) return '';
  if (node.kind === 'start') return t('luongDuyet.ai.at.start');
  if ((node.kind === 'condition' || node.kind === 'parallel') && place.branch) {
    const index = node.branches.findIndex((item) => item.key === place.branch);
    const branch = node.branches[index];
    return branch
      ? t('luongDuyet.ai.at.branch', {
          branch: describe.branch(node, branch, index),
          fork: describe.fork(node).title,
        })
      : '';
  }
  if (node.kind === 'step')
    return t('luongDuyet.ai.at.step', {
      step: describe.step(node, stepNumbers(graph).get(node.id) ?? 0).title,
    });
  if (node.kind === 'join') {
    const fork = byId.get(node.of);
    return fork && (fork.kind === 'condition' || fork.kind === 'parallel')
      ? t('luongDuyet.ai.at.join', { fork: describe.fork(fork).title })
      : '';
  }
  return '';
}

/**
 * Selects the page's own source for the chat once per path while `enabled`, unless the person took its chip off. A registered
 * source is only available, never selected, and the plugin clears the selection on a path change.
 */
function useSelectedDraft(kind: string, id: string, enabled: boolean): void {
  const { uiSources, selectUI, selectedUIKeys, removed } = useChatSources();
  const { pathname } = useLocation();
  const selectedAt = useRef<string | null>(null);
  const registered = uiSources.some(
    (source) => source.kind === kind && source.id === id,
  );
  useEffect(() => {
    if (!enabled || !registered || selectedAt.current === pathname) return;
    const key = uiItemKey({ kind, id });
    selectedAt.current = pathname;
    if (!selectedUIKeys.has(key) && !removed.has(key))
      selectUI({ kind, id }, true);
  }, [enabled, registered, pathname]); // eslint-disable-line react-hooks/exhaustive-deps -- selected once per path, on purpose
}

/**
 * "Cuộc trò chuyện mới" (and picking another conversation) gives the composer a fresh start, and the plugin clears every chip
 * with it: the object chip (`approvalFlow`) is marked removed and the selected UI source is dropped. The only public way back
 * is `openChat` with `pin` (un-removes the object, shown as a pinned chip until sent) and `uiSources` (selects the draft), and
 * `composerRevision` is the only sign of the fresh start. A chip the person took off by hand changes no revision, so it stays off.
 */
export function useRestoredOnFreshChat(
  type: string,
  label: string,
  enabled: boolean,
): void {
  const panel = useChatPanel();
  const revision = panel.composerRevision;
  const seen = useRef(revision);
  const latest = useRef({ openChat: panel.openChat, type, label, enabled });
  useLayoutEffect(() => {
    latest.current = { openChat: panel.openChat, type, label, enabled };
  });
  useEffect(() => {
    if (seen.current === revision) return;
    seen.current = revision;
    const now = latest.current;
    if (!now.enabled) return;
    now.openChat({
      pin: { kind: 'approvalFlow', id: now.type, label: now.label },
      uiSources: [{ kind: 'approval-flow-draft', id: now.type }],
    });
  }, [revision]);
}

/**
 * What the page gives the chat panel and the tool cards while it is open: the flow as page context, the diagram being
 * edited as a browser snapshot (selected for the chat as soon as the page registers it, once per path: the ✦ button of the
 * header opens the chat with it, and the chip removes it), and the bridge the cards act through. The
 * snapshot is read when a message is sent, never before.
 */
export function useFlowAiPage(input: {
  readonly door: { readonly ask: boolean };
  readonly type: string;
  readonly title: string;
  readonly graph: FlowGraph;
  readonly revision: number;
  readonly issues: readonly FlowIssue[];
  readonly canEdit: boolean;
  readonly trying: Readonly<Record<string, unknown>> | null;
  readonly issueText: (issue: FlowIssue) => string;
  readonly fieldTitle: (name: string) => string;
  readonly roleTitle: (role: string) => string;
  readonly place: (graph: FlowGraph) => void;
  readonly undo: () => void;
  readonly tryWith: (values: Readonly<Record<string, unknown>>) => void;
}): void {
  const { t } = useTranslation();
  // One visit is one mount of the page. `useId` repeats after a reload, so a card of an earlier visit would look like this one.
  const [visit] = useState(() => createUuid());
  const latest = useRef(input);
  useLayoutEffect(() => {
    latest.current = input;
  });
  useAgentContext({
    items: input.door.ask
      ? [
          {
            kind: 'approvalFlow',
            id: input.type,
            label: t('luongDuyet.ai.contextFlow', { title: input.title }),
          },
        ]
      : [],
  });
  const draftSource = input.door.ask
    ? {
        kind: 'approval-flow-draft',
        id: input.type,
        label: t('luongDuyet.ai.contextDraft', { title: input.title }),
        getSnapshot: () => {
          const now = latest.current;
          const roles = new Set<string>();
          const fields = new Set<string>();
          for (const node of now.graph.nodes) {
            if (node.kind === 'step')
              for (const source of node.who) {
                if (source.kind === 'role') roles.add(source.role);
                if (source.alsoRole) roles.add(source.alsoRole);
              }
            if (node.kind === 'condition') {
              if (node.rule.kind === 'ranges') fields.add(node.rule.field);
              for (const branch of node.branches)
                for (const condition of branch.when ?? [])
                  fields.add(condition.field);
            }
          }
          const snapshot = {
            kind: 'approval-flow-draft',
            id: now.type,
            visit,
            revision: now.revision,
            graph: JSON.parse(JSON.stringify(now.graph)) as never,
            issues: now.issues.map((issue) => ({
              code: issue.code,
              level: issue.level,
              ...(issue.node ? { node: issue.node } : {}),
              ...(issue.branch ? { branch: issue.branch } : {}),
              text: now.issueText(issue),
            })),
            names: {
              roles: Object.fromEntries(
                [...roles].map((role) => [role, now.roleTitle(role)]),
              ),
              fields: Object.fromEntries(
                [...fields].map((name) => [name, now.fieldTitle(name)]),
              ),
            },
          };
          if (JSON.stringify(snapshot).length > SNAPSHOT_LIMIT)
            throw new Error(t('luongDuyet.ai.tooBig'));
          return snapshot;
        },
      }
    : null;
  useChatUIContextSource(draftSource);
  // The ✦ button of the header opens the chat with no sources of its own, and a registered source is only available, never
  // selected (`useChatSources`). So the page selects its own draft, once per path (the plugin clears the selection on a
  // path change), and never again once the person took the chip off (`removed`).
  useSelectedDraft('approval-flow-draft', input.type, input.door.ask);
  useRestoredOnFreshChat(
    input.type,
    t('luongDuyet.ai.contextFlow', { title: input.title }),
    input.door.ask,
  );
  // The bridge: published after each change so the cards in the panel see the page as it is now.
  useEffect(() => {
    publishFlowPage({
      type: input.type,
      visit,
      revision: input.revision,
      graph: input.graph,
      canEdit: input.canEdit,
      trying: input.trying,
      issueText: input.issueText,
      fieldTitle: input.fieldTitle,
      place: input.place,
      undo: input.undo,
      tryWith: input.tryWith,
    });
  });
  useEffect(() => () => retireFlowPage(visit), [visit]);
}

/**
 * The box where a sentence is typed (mock-v2 04, and the "Tả bằng lời…" of a "+"): the sentence goes to the draft route,
 * which answers a diagram to put on the page or a question. The question appears under the box and the text stays for
 * the person to add to it. Nothing is saved by this. Without a model service (`viaChat`, only an agent on a runner) the
 * sentence goes to the chat instead: the panel opens for that agent with the sentence in the composer and the flow of this
 * page as context, and the agent answers with a link that puts its proposal on the diagram (`proposal.tsx`).
 */
export function DescribeBox({
  api,
  graph,
  at,
  rows = 3,
  focus = false,
  action,
  onDone,
  type,
  viaChat,
  onSent,
}: {
  readonly api: ReturnType<typeof useFlowApi>;
  readonly graph: FlowGraph;
  readonly at?: string;
  readonly rows?: number;
  readonly focus?: boolean;
  readonly action: string;
  readonly onDone: (draft: Draft & { readonly graph: FlowGraph }) => void;
  /** The document type of the page, for the chat's context; needed with `viaChat`. */
  readonly type?: string;
  /** No model service: go through the chat to this agent on a runner. */
  readonly viaChat?: { readonly agentId: string | null };
  /** After the chat was opened (a popover closes itself). */
  readonly onSent?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const panel = useChatPanel();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (focus) box.current?.focus();
  }, [focus]);
  const submit = useCallback(async () => {
    if (busy || text.trim().length < 3) return;
    if (viaChat) {
      panel.openChat({
        draft: at ? `${at}. ${text.trim()}` : text.trim(),
        uiSources: [{ kind: 'approval-flow-draft', id: type ?? '' }],
        ...(viaChat.agentId ? { agentId: viaChat.agentId } : {}),
      });
      setText('');
      onSent?.();
      return;
    }
    setBusy(true);
    setQuestion(null);
    setFailed(false);
    try {
      const answer = (
        await api.draft({ text: text.trim(), graph, ...(at ? { at } : {}) })
      ).data;
      if (answer.graph) onDone({ ...answer, graph: answer.graph });
      else if (answer.question) setQuestion(answer.question);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [api, at, busy, graph, onDone, onSent, panel, text, type, viaChat]);
  const hint = useId();
  return (
    <div className='grid gap-2' data-flow-describe=''>
      <Textarea
        ref={box}
        rows={rows}
        value={text}
        readOnly={busy}
        aria-describedby={hint}
        aria-label={t('luongDuyet.ai.describe.label')}
        placeholder={
          at
            ? t('luongDuyet.ai.describe.placeAt')
            : t('luongDuyet.ai.describe.placeholder')
        }
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void submit();
          }
        }}
      />
      <div className='flex items-start gap-3'>
        <p id={hint} className='min-w-0 flex-1 text-13 text-muted-foreground'>
          {viaChat
            ? t('luongDuyet.ai.describe.noteChat')
            : t('luongDuyet.ai.describe.note')}
        </p>
        <Button
          type='button'
          disabled={busy || text.trim().length < 3}
          onClick={() => void submit()}
        >
          <Sparkles aria-hidden='true' />
          {busy ? t('luongDuyet.ai.describe.drawing') : action}
        </Button>
      </div>
      {question ? (
        <p role='status' className='text-14' data-flow-question=''>
          {question}
        </p>
      ) : null}
      {failed ? (
        <p role='alert' className='text-14 text-destructive'>
          {t('luongDuyet.ai.describe.failed')}
        </p>
      ) : null}
    </div>
  );
}

/** The "Tả bằng lời…" popover of a "+": the same box, drawn where the menu was, closed by Esc or a press outside. */
export function DescribePopover({
  anchor,
  api,
  graph,
  at,
  onDone,
  onClose,
  type,
  viaChat,
}: {
  readonly anchor: HTMLElement;
  readonly api: ReturnType<typeof useFlowApi>;
  readonly graph: FlowGraph;
  readonly at: string;
  readonly onDone: (draft: Draft & { readonly graph: FlowGraph }) => void;
  readonly onClose: () => void;
  readonly type?: string;
  readonly viaChat?: { readonly agentId: string | null };
}): ReactElement {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  useLayoutEffect(() => {
    const rect = anchor.getBoundingClientRect();
    const own = box.current?.getBoundingClientRect();
    const width = own?.width ?? 320;
    const height = own?.height ?? 200;
    const below = rect.bottom + 4;
    const top =
      below + height > window.innerHeight - 8 ? rect.top - height - 4 : below;
    const zoom = cssZoom(box.current);
    setStyle({
      left:
        Math.min(
          Math.max(8, rect.left + rect.width / 2 - width / 2),
          window.innerWidth - width - 8,
        ) / zoom,
      top: Math.max(8, top) / zoom,
    });
  }, [anchor]);
  useEffect(() => {
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) onClose();
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        anchor.focus();
      }
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', keys, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', keys, true);
    };
  }, [anchor, onClose]);
  return (
    <div
      ref={box}
      role='dialog'
      aria-label={t('luongDuyet.ai.menu')}
      data-describe-popover=''
      style={style}
      className='fixed z-50 grid w-[min(22rem,calc(100vw-1rem))] gap-2 rounded-lg border bg-popover p-3 text-popover-foreground shadow-md'
    >
      <p className='text-14 font-semibold'>{t('luongDuyet.ai.menu')}</p>
      <p className='text-13 text-muted-foreground'>{at}</p>
      <DescribeBox
        api={api}
        graph={graph}
        at={at}
        rows={3}
        focus
        action={t('luongDuyet.ai.describe.add')}
        onDone={onDone}
        {...(type ? { type } : {})}
        {...(viaChat ? { viaChat, onSent: onClose } : {})}
      />
    </div>
  );
}
