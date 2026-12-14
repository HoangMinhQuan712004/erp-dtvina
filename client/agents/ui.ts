import agents from '@nocobase/app-plugin-agents/client';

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
