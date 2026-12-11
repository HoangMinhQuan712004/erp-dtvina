// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { AI_REPORT_TOOLS } from '../../client/agents/report-tools.js';
import { REPORT_QUESTIONS } from '../../client/agents/report-questions.js';
import { AI_REPORTS } from '../../server/ai-reports/catalog.js';

// The chat's report cards and sample questions (docs/design/lam-lai-ai.md, mục 8) follow the reports the AI really reads.
describe('the chat cards of the AI reports', () => {
  it('the card list is the catalog: every report tool has a card and no card is left over', () => {
    expect([...AI_REPORT_TOOLS].sort()).toEqual(
      AI_REPORTS.map((report) => report.tool).sort(),
    );
  });

  it('every sample question names a report the AI reads', () => {
    const keys = new Set(AI_REPORTS.map((report) => report.key));
    for (const question of REPORT_QUESTIONS)
      expect([question.id, keys.has(question.report)]).toEqual([
        question.id,
        true,
      ]);
  });
});
