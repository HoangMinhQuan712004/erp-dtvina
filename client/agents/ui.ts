import agents from '@nocobase/app-plugin-agents/client';

import { BashCard } from './bash-card.js';
import { MessageWithTail } from './message-tail.js';
import { ProposeCard, RouteCard } from './approval-cards.js';
import { ReportQuestions, ReportToolCard } from './report-cards.js';
import { AI_REPORT_TOOLS } from './report-tools.js';

/**
 * Registered once when the application starts (docs/design/lam-lai-ai.md, mục 8): a short card for every report the AI
 * reads, and sample questions in the empty chat. Both are the plugin's published extension points.
 */
for (const name of AI_REPORT_TOOLS)
  agents.toolRenderers.add({ name, component: ReportToolCard });
agents.slots.emptyState.add({
  key: 'erp2-report-questions',
  component: ReportQuestions,
});

// The cards of the approval flow page's AI (docs/design/luong-duyet-dag.md, 5b.4): the path a document takes, and a proposal
// that goes on the diagram unsaved. The two tools that only read (`approval_flow_read`, `approval_run_status`) keep the
// plugin's own card, as the model's words say what they found.
agents.toolRenderers.add({ name: 'approval_route', component: RouteCard });
agents.toolRenderers.add({
  name: 'approval_flow_propose',
  component: ProposeCard,
});

// The runner agent reaches the application only through `erp2 approval ...` in its `Bash` tool: one line per command in
// place of the plugin's JSON card (the runner's tool part is `dynamic-tool` with `toolName: 'Bash'`).
agents.toolRenderers.add({ name: 'Bash', component: BashCard });

// The line under the last message of a run that went quiet: "Đang làm tiếp" and the seconds since it last changed
// (`message-tail.tsx`), for the application's own agent and for the ones on a runner alike.
agents.components.replace('MessageItem', MessageWithTail as never);
