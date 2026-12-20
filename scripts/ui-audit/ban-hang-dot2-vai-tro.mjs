// A temporary role for the screens "without the group Giá và chi phí": whoever holds it may view delivery notes and what they refer to, nothing else.
// The test sales user (erp2-e2e-sales.env) holds it while `up` is in force; `down` takes the role away and deletes it.
//   set -a; . /root/.config/erp2-e2e.env; . /root/.config/erp2-e2e-sales.env; set +a; node scripts/ui-audit/ban-hang-dot2-vai-tro.mjs up|down
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const KEY = 'tmpdot2floor';
const api = createApi(BASE);
await api.signIn();
const say = (what, reply) => console.log(what, reply.status, reply.error ? JSON.stringify(reply.error).slice(0, 240) : '');

if (process.argv[2] === 'up') {
  const created = await api.json('/erp/permissions/roles', { method: 'POST', body: { key: KEY, title: 'Tạm: thủ kho đợt 2' } });
  if (created.status >= 300 && created.status !== 409) say('create', created);
  const role = (await api.json(`/erp/permissions/roles/${KEY}`)).data;
  const documents = {};
  for (const type of ['deliveryNote', 'salesOrder', 'customer', 'warehouse', 'item', 'uom', 'itemGroup'])
    documents[type] = { actions: ['view'], scope: 'erp.all', groups: {} };
  const saved = await api.json(`/erp/permissions/roles/${KEY}`, {
    method: 'PUT',
    body: { expectedRevision: role.revision, matrix: { documents, admin: [] } },
  });
  say('save', saved);
  const found = await api.json(`/erp/permissions/users?search=${encodeURIComponent(process.env.E2E_SALES_USER ?? '')}`);
  const user = (found.data?.items ?? found.data ?? []).find((one) => [one.username, one.email].includes(process.env.E2E_SALES_USER)) ?? (found.data?.items ?? found.data ?? [])[0];
  if (!user) throw new Error(`user not found: ${JSON.stringify(found.data).slice(0, 200)}`);
  const holders = await api.json(`/erp/permissions/roles/${KEY}/assignments`);
  say('assignments', holders);
  const assigned = await api.json(`/erp/permissions/roles/${KEY}/assignments`, {
    method: 'PUT',
    body: { users: [user.id ?? user.userId], expectedRevision: holders.data?.revision },
  });
  say('assign', assigned);
} else {
  const holders = await api.json(`/erp/permissions/roles/${KEY}/assignments`);
  say('assignments', holders);
  if (holders.status === 200)
    say('unassign', await api.json(`/erp/permissions/roles/${KEY}/assignments`, { method: 'PUT', body: { users: [], units: [], expectedRevision: holders.data?.revision } }));
  say('delete', await api.json(`/erp/permissions/roles/${KEY}`, { method: 'DELETE' }));
}
