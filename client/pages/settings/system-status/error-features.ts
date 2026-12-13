/**
 * Names a failing route the way a person knows it: the module and the screen (`Kế toán › Báo cáo tài chính`), never the
 * route pattern. The first rule that matches wins, so the narrow rules come before the wide ones. A route no rule knows
 * falls to `other`; the pattern itself is still shown, quietly, under the name.
 */
const RULES: readonly (readonly [RegExp, string])[] = [
  [
    /^\/api\/accounting\/(reports|financial|customReports|autoEmailReports|budgetVariance)/u,
    'accountingReports',
  ],
  [
    /^\/api\/accounting\/bank|^\/api\/accounting\/(reconciliation|unreconcile|processPaymentReconciliations)/u,
    'accountingBank',
  ],
  [/^\/api\/accounting\/journalEntr/u, 'accountingJournal'],
  [/^\/api\/accounting\/(assets|asset)/u, 'accountingAssets'],
  [/^\/api\/accounting\/(periodClosing|periods|repost)/u, 'accountingClosing'],
  [
    /^\/api\/accounting\/(invoices|openingInvoices|paymentRequests|dunnings|subscriptions)/u,
    'accountingInvoices',
  ],
  [/^\/api\/accounting\//u, 'accounting'],
  [/^\/api\/erp\/permissions|^\/api\/permission/u, 'permissions'],
  [/^\/api\/erp\/users|^\/api\/users/u, 'users'],
  [/^\/api\/erp\//u, 'erpSettings'],
  [/^\/api\/documents/u, 'documents'],
  [/^\/api\/approvals/u, 'approvals'],
  [/^\/api\/print/u, 'print'],
  [/^\/api\/process/u, 'process'],
  [/^\/api\/me\b/u, 'me'],
  [/^\/api\/excel/u, 'excel'],
  [/^\/api\/numbering/u, 'numbering'],
  [/^\/api\/work/u, 'work'],
  [/^\/api\/audit/u, 'audit'],
  [/^\/api\/org/u, 'organization'],
  [/^\/api\/systemStatus/u, 'systemStatus'],
  [/^\/api\/backgroundJobs/u, 'backgroundJobs'],
  [/^\/api\/aiAssistant|^\/api\/agents/u, 'ai'],
  [/^\/api\/inbox/u, 'inbox'],
  [/^\/(client|node_modules|@)/u, 'pages'],
];

/** The key under `systemStatus.features.*` that names the route. */
export function featureKeyOf(route: string): string {
  for (const [pattern, key] of RULES) if (pattern.test(route)) return key;
  return 'other';
}

/**
 * The feature that failed most: the routes are grouped by the feature they belong to (many page files of one screen are one
 * feature), their counts added. Returns one route standing for the group: the busiest of it, with the group's total and its
 * latest time, so the sentence "Nhiều nhất ở X: n trong m yêu cầu lỗi" counts what a person calls one thing.
 */
export function topFeature<
  T extends { route: string; count: number; lastAt: number },
>(routes: readonly T[]): T | undefined {
  const groups = new Map<string, { sum: number; last: number; best: T }>();
  for (const route of routes) {
    const key = featureKeyOf(route.route);
    const group = groups.get(key);
    if (!group)
      groups.set(key, { sum: route.count, last: route.lastAt, best: route });
    else {
      group.sum += route.count;
      group.last = Math.max(group.last, route.lastAt);
      if (route.count > group.best.count) group.best = route;
    }
  }
  let top: { sum: number; last: number; best: T } | undefined;
  for (const group of groups.values())
    if (!top || group.sum > top.sum) top = group;
  return top ? { ...top.best, count: top.sum, lastAt: top.last } : undefined;
}
