/**
 * Sample questions the empty chat offers (docs/design/lam-lai-ai.md, mục 8.1): each is answerable by one report the AI
 * reads, named by its key in `AI_REPORTS`; `tests/server/ai-report-cards.test.ts` checks the key exists. The text is the
 * translation key under `pageTabs.ai.chat.questions`.
 */
export const REPORT_QUESTIONS: readonly {
  readonly id: string;
  readonly report: string;
}[] = [
  { id: 'payable', report: 'aging' },
  { id: 'profit', report: 'profit-and-loss' },
  { id: 'position', report: 'balance-sheet' },
  { id: 'margin', report: 'gross-net' },
];
