import { defineSeed } from '@nocobase/db';

/**
 * One retention row per audit group, kept indefinitely by default (docs/design/audit.md, "Lưu giữ"). Created only when
 * missing, so a retention an administrator has set is never reset.
 */
export default defineSeed({
  name: '202611211001_audit_retention',
  async run(seed) {
    for (const category of ['data', 'export', 'security', 'admin'])
      if (!(await seed.repository('auditRetention').exists({ filter: { category } })))
        await seed.repository('auditRetention').createOne({ values: { category, days: null } });
  },
});
