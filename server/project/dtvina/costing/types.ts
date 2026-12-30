import {
  defineDocumentType,
  type DocumentFieldDefinition,
  type DocumentType,
} from '../../../documents/registry.js';
import type { DocumentRules } from '../../../documents/rules.js';
import { DocumentError } from '../../../documents/values.js';
import { numberOf } from '../../../accounting/posting-math.js';
import { SALES_SUBSYSTEM } from '../../../sales/documents.js';
import { COST_GROUPS, totalsOf, type CostGroup } from './formula.js';

/**
 * Bảng tính giá thành: what one piece of a product costs before it is made. Its money is the group `cost`. Confirmed it is the
 * price list of the workshop to itself: a change is a copy ("Nhân bản"). Nothing is posted.
 *
 * The tables are those of `202612311010_dtv_costings`; a change to a field here needs a new migration.
 */
export const DTV_COSTING = 'dtvCosting';
export const COSTINGS = 'dtvCostings';
export const COSTING_LINES = 'dtvCostingLines';
/** Which estimate the price of a quotation came from. The core's tables take no column of ours. */
export const QUOTATION_COSTINGS = 'dtvQuotationCostings';

const MONEY = [21, 9] as const;
export const TOTALS = [
  'matTotal',
  'addTotal',
  'deprTotal',
  'laborTotal',
  'mgmtTotal',
  'unitCost',
  'lotTotal',
] as const;

const f = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `dtvCosting.fields.${name}`,
});

export const costingType = (): DocumentType =>
  defineDocumentType({
    key: DTV_COSTING,
    collection: COSTINGS,
    kind: 'document',
    title: 'dtvCosting.title',
    subsystem: SALES_SUBSYSTEM,
    numbering: {
      pattern: 'TG-{YYYY}-{#####}',
      reset: 'year',
      dateField: 'postingDate',
    },
    fields: {
      name: f('name', {
        type: 'string',
        maxLength: 255,
        required: true,
        searchable: true,
      }),
      itemId: f('itemId', {
        type: 'catalog',
        catalog: 'item',
        required: true,
        filterable: true,
      }),
      postingDate: f('postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      lot: f('lot', { type: 'decimal', digits: MONEY, min: 0 }),
      note: f('note', { type: 'text' }),
      // Counted from the lines on every save.
      ...Object.fromEntries(
        TOTALS.map((name) => [
          name,
          f(name, { type: 'decimal', digits: MONEY }),
        ]),
      ),
    },
    fieldGroups: [
      {
        key: 'cost',
        title: 'docs.groups.cost',
        highRisk: true,
        fields: [...TOTALS],
        lines: { items: ['price'] },
      },
    ],
    lines: [
      {
        key: 'items',
        collection: COSTING_LINES,
        title: 'dtvCosting.lines',
        fields: {
          group: f('group', {
            type: 'choice',
            required: true,
            options: COST_GROUPS.map((value) => ({
              value,
              title: `dtvCosting.groups.${value}`,
            })),
          }),
          itemId: f('lineItem', { type: 'catalog', catalog: 'item' }),
          workstationId: f('workstationId', {
            type: 'catalog',
            catalog: 'workstation',
          }),
          name: f('lineName', { type: 'string', maxLength: 255 }),
          basis: f('basis', { type: 'string', maxLength: 140 }),
          qty: f('qty', { type: 'decimal', digits: MONEY, min: 0 }),
          price: f('price', { type: 'decimal', digits: MONEY, min: 0 }),
        },
      },
    ],
    process: {
      rules: {
        submit: async ({ lineCount }) =>
          (await lineCount('items')) > 0 || {
            code: 'ACCOUNTING_DTV_COSTING_NO_LINES',
            field: 'lines',
            message: 'The estimate has no line.',
          },
      },
    },
  });

type Row = Record<string, unknown>;

export const costingRules = (): DocumentRules => ({
  async lines({ tx }, { id, before, values, lines }) {
    const lotTyped = 'lot' in values;
    const sent = lines?.items;
    const rows: readonly Row[] | null =
      sent ??
      (id && lotTyped
        ? await tx.query
            .selectFrom(COSTING_LINES)
            .select(['group', 'qty', 'price'])
            .where('documentId', '=', id)
            .execute<Row>()
        : null);
    if (
      sent &&
      !sent.every((row) => row.name || row.itemId || row.workstationId)
    )
      throw new DocumentError(
        'INVALID_VALUE',
        'Every line says what it is for.',
        `lines.items.${sent.findIndex((row) => !(row.name || row.itemId || row.workstationId))}.name`,
      );
    // The totals are the server's: whatever a client sends for them goes.
    for (const name of TOTALS) delete values[name];
    if (!rows && id) return;
    Object.assign(
      values,
      totalsOf(
        (rows ?? []).map((row) => ({
          group: String(row.group) as CostGroup,
          qty: numberOf(row.qty),
          price: numberOf(row.price),
        })),
        numberOf(lotTyped ? values.lot : before?.lot),
      ),
    );
  },
});
