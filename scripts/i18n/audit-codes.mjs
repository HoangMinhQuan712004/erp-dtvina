// The audit page names an action, an object type, a module and a subsystem by `audit.actions.<code>`,
// `audit.objectTypes.<code>`, `audit.modules.<code>`, `audit.subsystems.<code>`: a code with no key shows as the raw code.
// This lists the codes the development database holds that the Vietnamese words do not name.
// Usage: npx tsx scripts/i18n/audit-codes.mjs   (reads storage/database.sqlite read-only)
import { execFileSync } from 'node:child_process';
import viVN from '../../client/locales/vi-VN.ts';

const q = (sql) =>
  execFileSync('sqlite3', ['-readonly', 'storage/database.sqlite', sql], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .filter(Boolean);
const audit = viVN.audit ?? {};
const flat = (o, p = '') =>
  Object.entries(o ?? {}).flatMap(([k, v]) =>
    typeof v === 'string' ? [p + k] : flat(v, `${p}${k}.`),
  );
for (const [column, group] of [
  ['action', 'actions'],
  ['object_type', 'objectTypes'],
  ['module', 'modules'],
  ['subsystem', 'subsystems'],
]) {
  const known = new Set(flat(audit[group]));
  const codes = q(
    `select distinct ${column} from audit_events where ${column} is not null`,
  );
  const missing = codes.filter((c) => !known.has(c));
  console.log(
    `${group}: ${missing.length}/${codes.length} missing: ${missing.join(' ')}`,
  );
}
