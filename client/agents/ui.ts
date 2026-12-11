import agents from '@nocobase/app-plugin-agents/client';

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
