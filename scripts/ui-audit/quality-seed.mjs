// Test data for the screens of Kiểm tra chất lượng (K57c): switches the part on, makes a template, a flagged item and receipts with
// checks in each state. Usage:
//   set -a; . /root/.config/erp2-e2e.env; set +a; node scripts/ui-audit/quality-seed.mjs <outDir>
// Writes <outDir>/ids.json. Test data on the dev database only; nothing is printed of the credentials.
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const today = new Date().toLocaleDateString('sv');
const mark = randomUUID().slice(0, 6);
const must = (reply, what) => {
  if (reply.status >= 300) throw new Error(`${what}: ${reply.status} ${JSON.stringify(reply.error)}`);
  return reply;
};
const make = async (type, values, extra = {}) =>
  must(await api.json(`/documents/${type}/records`, { method: 'POST', body: { values, ...extra } }), type).data.id;
const step = async (type, id, name) =>
  must(await api.json(`/documents/${type}/records/${id}/transitions/${name}`, { method: 'POST', body: {} }), `${type} ${name}`);

const settings = must(await api.json('/features/settings'), 'features').data;
const now = (settings.items ?? []).filter((one) => !one.enabled).map((one) => one.key);
const disabled = now.filter((key) => key !== 'qualityInspection');
if (disabled.length !== now.length)
  must(await api.json('/features/settings', { method: 'PUT', body: { version: settings.version, disabled } }), 'switch on');
must(await api.json('/settings/stock', { method: 'PUT', body: { actionIfQualityInspectionIsNotSubmitted: 'Stop', actionIfQualityInspectionIsRejected: 'Stop' } }), 'stock settings');

const uom = await make('uom', { name: `Kg ${mark}` });
const itemGroup = await make('itemGroup', { name: `Nhóm ${mark}` });
const warehouse = await make('warehouse', { name: `Kho ${mark}` });
const supplier = await make('supplier', { name: `Hạt Việt ${mark}` });
const group = await make('qualityInspectionParameterGroup', { name: `Hạt ${mark}` });
const moisture = await make('qualityInspectionParameter', { name: `Độ ẩm ${mark}`, parameterGroup: group });
const smell = await make('qualityInspectionParameter', { name: `Mùi ${mark}`, parameterGroup: group });
const template = await make(
  'qualityInspectionTemplate',
  { name: `Cacao ${mark}` },
  {
    lines: {
      parameters: [
        { values: { specification: moisture, numeric: true, minValue: 0, maxValue: 7.5 } },
        { values: { specification: smell, numeric: false, value: 'Chua nhẹ' } },
      ],
    },
  },
);
const item = await make(
  'item',
  { name: `Cacao nhân ${mark}`, uom, itemGroup, inspectionRequiredBeforePurchase: true, qualityInspectionTemplate: template },
  { code: `CC-${mark}` },
);
const plain = await make('item', { name: `Túi đựng ${mark}`, uom, itemGroup }, { code: `TD-${mark}` });

async function receipt(rows) {
  const order = await make(
    'purchaseOrder',
    { supplier, transactionDate: today, scheduleDate: today, setWarehouse: warehouse },
    { lines: { items: rows.map((row) => ({ values: { itemCode: row, qty: 200, rate: 45000 } })) } },
  );
  await step('purchaseOrder', order, 'submit');
  const got = await api.json(`/documents/purchaseOrder/records/${order}`);
  const lines = got.data?.lines?.items ?? [];
  return make(
    'purchaseReceipt',
    { supplier, postingDate: today },
    {
      sources: [{ type: 'purchaseOrder', id: order }],
      lines: {
        items: rows.map((row, at) => ({
          values: { itemCode: row, warehouse, qty: 200 },
          source: { type: 'purchaseOrder', id: order, lineId: String(lines[at]?.id ?? lines[at]?.values?.id) },
        })),
      },
    },
  );
}
const inspect = (receiptId, itemCode) =>
  make('qualityInspection', { referenceType: 'purchaseReceipt', referenceName: receiptId, itemCode });
async function read(id, moist, word = 'Chua nhẹ') {
  const got = must(await api.json(`/documents/qualityInspection/records/${id}`), 'read inspection').data;
  const rows = got.lines?.readings ?? [];
  const lines = rows.map((row, at) => {
    const values = { ...(row.values ?? row) };
    for (const key of ['id', 'documentId', 'sort']) delete values[key];
    for (const key of Object.keys(values)) if (values[key] === null) delete values[key];
    if (at === 0) moist.forEach((value, index) => (values[`reading${index + 1}`] = value));
    else values.readingValue = word;
    return { values };
  });
  must(await api.json(`/documents/qualityInspection/records/${id}`, { method: 'PATCH', body: { lines: { readings: lines } } }), 'readings');
}

const r1 = await receipt([item, plain]); // no check yet: "nhan"
const r2 = await receipt([item]); // a draft check holds it: "nhan-chan"
const i2 = await inspect(r2, item);
await read(i2, ['7,1', '7,4']);
const r3 = await receipt([item]); // a rejected approved check: "nhan-canh-bao" under Warn
const i3 = await inspect(r3, item);
await read(i3, ['9', '8,4', '8,8']);
await step('qualityInspection', i3, 'submit');
const r4 = await receipt([item]); // passed
const i4 = await inspect(r4, item);
await read(i4, ['6,1', '6,4', '6,2']);
await step('qualityInspection', i4, 'submit');
const r5 = await receipt([item]); // a fresh draft check with nothing typed: "kn-nhap"
const i5 = await inspect(r5, item);
writeFileSync(
  `${out}/ids.json`,
  JSON.stringify({ item, plain, template, moisture, group, r1, r2, r3, r4, r5, i2, i3, i4, i5, supplier, warehouse }, null, 2),
);
console.log(JSON.stringify({ item, template, r1, r2, r3, r4, r5, i2, i3, i4, i5 }));
