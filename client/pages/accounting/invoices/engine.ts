import { useApiClient } from '@nocobase/app-client';
import {
  importVatRateOfTemplate,
  type ItemTaxTemplateRow,
  type PaymentTermInput,
  type RoundingMethod,
} from '@erp2/accounting-calc';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useBuyingReads, useSellingReads } from '#hooks/use-buying-reads';
import { useListData } from '#hooks/use-list-data';

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { NO_CONTEXT, recalculate, type CalcContext } from './calc.js';
import { useFeatureOff } from '#lib/features';
import { usesShortInvoice } from '../../purchasing/invoice/invoice-short-model.js';
import { deferredFromItem, deferredSideOf, endFromStart } from './deferred.js';
import { today } from './draft.js';
import { followImport, isImportTaxed } from './import-form.js';
import { useLatest } from '#hooks/use-latest';
import { renderTermsText } from './terms-text.js';
import type { InvoiceKind } from './kinds.js';

/**
 * What the form does when something is typed: the figures are worked out again (`calc.ts`), and a party, an item, a tax
 * template or a payment template brings in what it knows (docs/design/accounting-ui.md 5, "Tự điền"). The server has no
 * "details of this party" call, so the form reads the catalog records the way the line editor does (`documents/<type>/records/<id>`).
 */

type Record_ = Record<string, unknown>;

const text = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return '';
};

const decimal = (value: unknown): string => {
  const raw = text(value);
  return /^-?\d+\.\d+$/u.test(raw)
    ? raw.replace(/0+$/u, '').replace(/\.$/u, '')
    : raw;
};

const num = (value: unknown): number | null => {
  const raw = text(value);
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

interface SettingsData {
  readonly roundingMethod?: RoundingMethod;
  readonly enableDiscountsAndMargin?: boolean;
  readonly enableDiscountAccounting?: boolean;
  readonly previewMode?: boolean;
  readonly unlinkPaymentOnCancellationOfInvoice?: boolean;
  readonly addTaxesFromItemTaxTemplate?: boolean;
}

interface CompanyData {
  readonly [name: string]: string | null | undefined;
}

/**
 * The accounting settings and the company, the two things every invoice screen asks. A purchase invoice reads Mua hàng's own
 * answer, which carries just what the form reads, while Kế toán is off and for a person who may not read the accounting
 * settings (`useBuyingReads`).
 */
export function useInvoiceSettings(kind: InvoiceKind): {
  readonly settings: SettingsData;
  readonly company: CompanyData;
  readonly ready: boolean;
} {
  const reads = useBuyingReads();
  const sellReads = useSellingReads();
  const purchase = kind.key === 'purchase';
  const viaBuying = purchase && reads === 'purchasing';
  const viaSales = !purchase && sellReads === 'sales';
  const viaBooks = purchase
    ? reads === 'accounting'
    : sellReads === 'accounting';
  const settings = useListData<{ data: SettingsData }>('accounting/settings', {
    active: viaBooks,
  });
  const company = useListData<{ data: CompanyData }>('accounting/company', {
    active: viaBooks,
  });
  const buying = useListData<{
    data: { settings: SettingsData; company: CompanyData };
  }>('purchasing/formSettings', { active: viaBuying });
  const selling = useListData<{
    data: { settings: SettingsData; company: CompanyData };
  }>('sales/formSettings', { active: viaSales });
  if (!viaBooks) {
    const own = viaSales ? selling : buying;
    return {
      settings: own.data?.data.settings ?? {},
      company: own.data?.data.company ?? {},
      ready: Boolean(own.data),
    };
  }
  return {
    settings: settings.data?.data ?? {},
    company: company.data?.data ?? {},
    ready: Boolean(settings.data && company.data),
  };
}

/** The first row of a catalog record's line table, as the party's account row or the item's defaults are. */
const firstLine = (record: Record_, key: string): Record_ | undefined => {
  const lines = (record.lines ?? {}) as Record<string, Record_[] | undefined>;
  return lines[key]?.[0];
};

/** What the person typed in a line, left as it is; the rest of the row is the package's. */
function rowsOf(draft: CatalogDraft, key: string): readonly LineDraft[] {
  return draft.lines[key] ?? [];
}

export interface InvoiceEngineOptions {
  readonly kind: InvoiceKind;
  readonly draft: CatalogDraft;
  /** Left out, the invoice reads only and nothing is worked out. */
  /**
   * `work.before` is the draft as it stood before the form's own work on this step (the figures, the due date, the party's
   * details, an item's price): the cells that moved between it and the handed draft are not the person's typing, so the edited
   * count leaves them out.
   */
  readonly onChange?: (
    draft: CatalogDraft,
    work: { readonly before: CatalogDraft },
  ) => void;
  readonly settings: SettingsData;
  readonly company: CompanyData;
}

export interface Refusal {
  readonly code: string;
  readonly row: number | null;
}

export interface InvoiceEngine {
  /** Every change the person makes goes through here: the figures follow, and what the change implies is brought in. */
  readonly change: (next: CatalogDraft) => void;
  readonly refusal: Refusal | undefined;
  /** The schedule's rows are the person's own typing. */
  readonly manualSchedule: boolean;
  /** The terms of the payment template the invoice names. */
  readonly terms: readonly PaymentTermInput[];
  /** A sentence key the form shows once, when the engine did something the person did not type (cleared the template). */
  readonly notice: string | undefined;
  /** Puts rows of the advances table (a pick from the list of advances) into the invoice and works the figures again. */
  readonly commit: (next: CatalogDraft) => void;
  /** The rate of the invoice's currency on its date is not entered (`ACCOUNTING_FX_RATE_MISSING`): the rate cell says so. */
  readonly rateMissing: boolean;
  /**
   * The draft as the last change left it, even before the form drew it. A cell that was not drawn again (`DocLines`
   * `cellDeps`) writes through this, not through the draft of the render that made it.
   */
  readonly latest: () => CatalogDraft;
}

/** The import VAT rate an item tax template gives a row, as the form holds it ('' is "not subject to VAT"). */
function importVatRateText(template: Record_ | undefined): string {
  const lines = (template?.lines ?? {}) as Record<
    string,
    Record_[] | undefined
  >;
  const rate = importVatRateOfTemplate(
    template && {
      vatKind: text(template.vatKind) || null,
      rates: (lines.taxes ?? [])
        .filter((row) => row.notApplicable !== true)
        .map((row) => num(row.taxRate)),
    },
  );
  return rate === null ? '' : String(rate);
}

/** The invoice's working: the context the calculation needs, and the autofill on a pick. */
export function useInvoiceEngine({
  kind,
  draft,
  onChange,
  settings,
  company,
}: InvoiceEngineOptions): InvoiceEngine {
  const api = useApiClient();
  const shortEntry = useFeatureOff('fullEntry');
  // A purchase invoice asks Mua hàng's routes when the accounting ones are closed to it (Kế toán off, or no right to them).
  const reads = useBuyingReads();
  const sellReads = useSellingReads();
  const viaBuying = kind.key === 'purchase' && reads !== 'accounting';
  const viaSales = kind.key === 'sales' && sellReads !== 'accounting';
  const draftRef = useRef(draft);
  useLayoutEffect(() => {
    draftRef.current = draft;
  });
  const [refusal, setRefusal] = useState<Refusal>();
  const [loadedTerms, setLoadedTerms] = useState<{
    readonly id: string;
    readonly terms: readonly PaymentTermInput[];
  }>();
  const [itemTax, setItemTax] = useState<
    Readonly<Record<string, readonly ItemTaxTemplateRow[]>>
  >({});
  const [manual, setManual] = useState(
    // A saved schedule of several rows with no template behind it is the person's own.
    () =>
      !draft.values.paymentTermsTemplate &&
      rowsOf(draft, 'paymentSchedule').length > 1,
  );
  const [notice, setNotice] = useState<string>();
  const [rateMissing, setRateMissing] = useState(false);
  // What the tax table looked like when a template last filled it (undefined: not known yet, read at the first need).
  const cacheRef = useRef(new Map<string, Promise<Record_ | undefined>>());
  const template = draft.values.paymentTermsTemplate ?? '';
  const terms = useMemo<readonly PaymentTermInput[]>(
    () => (loadedTerms && loadedTerms.id === template ? loadedTerms.terms : []),
    [loadedTerms, template],
  );
  const context = useMemo<CalcContext>(
    () => ({
      ...NO_CONTEXT,
      kind: kind.key,
      roundingMethod: settings.roundingMethod ?? 'bankers',
      itemTaxTemplates: itemTax,
      terms,
      manualSchedule: manual,
      addItemTaxRows: Boolean(settings.addTaxesFromItemTaxTemplate),
    }),
    [
      kind.key,
      settings.roundingMethod,
      settings.addTaxesFromItemTaxTemplate,
      itemTax,
      terms,
      manual,
    ],
  );
  const ctxRef = useRef(context);
  const changeRef = useRef(onChange);
  useLayoutEffect(() => {
    ctxRef.current = context;
    changeRef.current = onChange;
  });

  const record = useCallback(
    (catalog: string, id: string): Promise<Record_ | undefined> => {
      const key = `${catalog}:${id}`;
      const held = cacheRef.current.get(key);
      if (held) return held;
      const asked = api
        .request<{ data: Record_ }>({
          path: `documents/${catalog}/records/${encodeURIComponent(id)}`,
        })
        .then((answer) => answer.data)
        .catch(() => undefined);
      cacheRef.current.set(key, asked);
      return asked;
    },
    [api],
  );

  /** Works the figures out for a draft and hands it to the form; a draft the package refuses is handed as typed. */
  const finish = useCallback(
    (
      next: CatalogDraft,
      context: CalcContext = ctxRef.current,
      work = false,
    ) => {
      // A step the person typed is worked on from what they typed; a step of the form's own, from what stood.
      const before = work ? draftRef.current : next;
      const previous = draftRef.current;
      const result = recalculate(next, context);
      setRefusal(result.refusal);
      // Imported goods: the import taxes follow the rows' values and rates (nhap-khau.md 3.2).
      const draft =
        context.kind === 'purchase'
          ? followImport(previous, result.draft)
          : result.draft;
      draftRef.current = draft;
      changeRef.current?.(draft, { before });
    },
    [],
  );

  // The terms of the template the invoice names.
  useEffect(() => {
    if (!template) return;
    let live = true;
    void record('paymentTermsTemplate', template).then((found) => {
      if (!live || !found) return;
      const rows =
        ((found.lines ?? {}) as Record<string, Record_[]>).terms ?? [];
      const read = rows.map((row): PaymentTermInput => ({
        paymentTerm: text(row.paymentTerm) || null,
        description: text(row.description) || null,
        invoicePortion: num(row.invoicePortion),
        discountType: (text(row.discountType) || null) as
          'percentage' | 'amount' | null,
        discount: num(row.discount),
        modeOfPayment: text(row.modeOfPayment) || null,
        dueDateBasedOn: (text(row.dueDateBasedOn) || null) as
          | 'daysAfterInvoiceDate'
          | 'daysAfterEndOfInvoiceMonth'
          | 'monthsAfterEndOfInvoiceMonth'
          | null,
        creditDays: num(row.creditDays),
        creditMonths: num(row.creditMonths),
        discountValidityBasedOn: (text(row.discountValidityBasedOn) || null) as
          'daysAfterInvoiceDate' | null,
        discountValidity: num(row.discountValidity),
      }));
      setLoadedTerms({ id: template, terms: read });
    });
    return () => {
      live = false;
    };
  }, [template, record]);

  // The terms and conditions the invoice names (`tc_name`): choosing one puts its text into `terms`, choosing none empties it. The value
  // the invoice opened with is left as it is.
  const tcName = draft.values.tcName ?? '';
  const seenTcRef = useRef(tcName);
  useEffect(() => {
    if (seenTcRef.current === tcName) return;
    seenTcRef.current = tcName;
    if (!changeRef.current) return;
    let live = true;
    const put = (terms: string): void => {
      const current = draftRef.current;
      if ((current.values.terms ?? '') === terms) return;
      const next = { ...current, values: { ...current.values, terms } };
      draftRef.current = next;
      changeRef.current?.(next, { before: current });
    };
    if (!tcName) {
      put('');
      return;
    }
    void record('termsAndConditions', tcName).then((found) => {
      if (!live || !found) return;
      put(renderTermsText(text(found.terms), draftRef.current.values));
    });
    return () => {
      live = false;
    };
  }, [tcName, record]);

  // The item tax templates the rows name, read once each.
  const wanted = rowsOf(draft, 'items')
    .map((row) => row.values.itemTaxTemplate ?? '')
    .filter((id) => id && !itemTax[id])
    .join(',');
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    for (const id of new Set(wanted.split(','))) {
      // The rows as the save reads them: the VAT account of the invoice's side only.
      const rows = api
        .request<{ data: Record_[] }>({
          path:
            kind.key === 'sales'
              ? 'sales/itemTaxRows'
              : 'purchasing/itemTaxRows',
          query: { template: id },
        })
        .then((answer) => answer.data)
        .catch(() => undefined);
      void rows.then((found) => {
        if (!live || !found) return;
        setItemTax((held) => ({
          ...held,
          [id]: found.map((row) => ({
            taxType: text(row.taxType),
            taxRate: num(row.taxRate),
            notApplicable: row.notApplicable === true,
          })),
        }));
      });
    }
    return () => {
      live = false;
    };
  }, [wanted, api, kind.key]);

  // When what the calculation reads arrives (the terms, an item tax template), the figures follow.
  const readyKey = `${terms.length}:${Object.keys(itemTax).join(',')}:${settings.addTaxesFromItemTaxTemplate ? 1 : 0}`;
  const seenReadyRef = useRef(readyKey);
  useEffect(() => {
    if (seenReadyRef.current === readyKey) return;
    seenReadyRef.current = readyKey;
    const current = draftRef.current;
    if (!changeRef.current || !current.values.postingDate) return;
    // A saved invoice already holds the server's figures: only a draft the work changes is handed back (never "Chưa lưu"
    // for what the person did not type).
    const result = recalculate(current, ctxRef.current);
    setRefusal(result.refusal);
    if (
      JSON.stringify(result.draft.values) === JSON.stringify(current.values) &&
      JSON.stringify(result.draft.lines) === JSON.stringify(current.lines)
    )
      return;
    draftRef.current = result.draft;
    changeRef.current(result.draft, { before: current });
  }, [readyKey]);

  /** What a party brings: its name, its account, its terms, its price list. */
  const fillParty = useCallback(
    async (id: string) => {
      const found = await record(kind.partyCatalog, id);
      if (!found || draftRef.current.values[kind.party] !== id) return;
      const row = firstLine(found, 'accounts');
      const values: Record<string, string> = { ...draftRef.current.values };
      values[kind.partyName] = text(found.name);
      values.taxId = text(found.taxId);
      values[kind.partyGroupField] = text(found[kind.partyGroupField]);
      if (kind.key === 'sales') values.territory = text(found.territory);
      values[kind.priceListField] = text(found.defaultPriceList);
      values.paymentTermsTemplate = text(found.paymentTerms);
      // `get_party_details`: the voucher takes the party's tax category.
      values.taxCategory = text(found.taxCategory);
      values[kind.accountField] =
        text(row?.account) ||
        text(
          company[
            kind.key === 'sales'
              ? 'defaultReceivableAccount'
              : 'defaultPayableAccount'
          ],
        );
      setManual(false);
      finish(
        { ...draftRef.current, values },
        { ...ctxRef.current, manualSchedule: false },
        true,
      );
    },
    [kind, company, record, finish],
  );

  /** What an item brings to its row: name, unit, price, account, cost centre and tax template. */
  const fillItem = useCallback(
    async (rowKey: string, id: string) => {
      const rateAtPick = rowsOf(draftRef.current, 'items').find(
        (row) => row.key === rowKey,
      )?.values.rate;
      const found = await record('item', id);
      if (!found) return;
      const current = rowsOf(draftRef.current, 'items').find(
        (row) => row.key === rowKey,
      );
      if (!current || current.values.itemCode !== id) return;
      const defaults = firstLine(found, 'itemDefaults');
      const taxRow = firstLine(found, 'taxes');
      // B19: what the item (its group, the company) says about deferring; `calculate_service_end_date`.
      const side = deferredSideOf(kind.key);
      const itemGroup = text(found.itemGroup);
      const group =
        itemGroup && !text(defaults?.[side.account])
          ? await record('itemGroup', itemGroup)
          : undefined;
      const deferredBrought = (values: Record<string, string>) =>
        deferredFromItem({
          side,
          row: values,
          item: found,
          itemAccount: text(defaults?.[side.account]),
          groupAccount: text(
            firstLine(group ?? {}, 'itemGroupDefaults')?.[side.account],
          ),
          companyAccount: text(company[side.companyAccount]),
          postingDate: text(draftRef.current.values.postingDate) || today(),
        });
      const account =
        kind.key === 'sales'
          ? text(defaults?.incomeAccount) || text(company.defaultIncomeAccount)
          : text(defaults?.expenseAccount) ||
            text(company.defaultExpenseAccount);
      const centre =
        kind.key === 'sales'
          ? text(defaults?.sellingCostCenter)
          : text(defaults?.buyingCostCenter);
      let listed: string | undefined;
      const askedOfServer =
        kind.key === 'purchase' &&
        shortEntry &&
        usesShortInvoice(draftRef.current.values);
      // The short purchase invoice asks the server, with the rule of the other buying forms (`use-buying-prices.ts`).
      const list = askedOfServer
        ? undefined
        : draftRef.current.values[kind.priceListField];
      if (list) {
        const prices = await record('priceList', list);
        const rows = Object.values(
          (prices?.lines ?? {}) as Record<string, Record_[]>,
        ).flat();
        listed = decimal(
          rows.find(
            (row) => text(row.item) === id && text(row.uom) === text(found.uom),
          )?.price,
        );
      }
      const itemTaxTemplate = text(taxRow?.itemTaxTemplate);
      const imported =
        kind.key === 'purchase' && isImportTaxed(draftRef.current.values);
      const importTemplate =
        imported && itemTaxTemplate
          ? await record('itemTaxTemplate', itemTaxTemplate)
          : undefined;
      // `get_price_list_rate` (stock/get_item_details.py): the price is the one of the price list; an item with none in the list has no
      // price (the item's own "Standard Selling Rate" is not kept: it made the Item Price when the item was added).
      const rate = listed ?? '';
      const now = rowsOf(draftRef.current, 'items').find(
        (row) => row.key === rowKey,
      );
      if (!now || now.values.itemCode !== id) return;
      const itemsNow = rowsOf(draftRef.current, 'items').map((row) => {
        if (row.key !== rowKey) return row;
        const values: Record<string, string> = { ...row.values };
        values.itemName = text(found.name);
        values.description = text(found.description) || text(found.name);
        values.uom = text(found.uom);
        values.stockUom = text(found.uom);
        values.uomDiffers = '';
        values.itemGroup = text(found.itemGroup);
        // Bán hàng dot 6: the tax-industry group of the item, which the row may change while the invoice states its tax plainly.
        if (kind.key === 'sales')
          values.taxIndustryGroup = text(found.taxIndustryGroup);
        // The short entry leaves the box empty until a quantity is typed, and an empty box counts as nothing: a "1" put
        // in here would not show in a box that already holds the cursor.
        values.qty = values.qty || (shortEntry ? '' : '1');
        values.conversionFactor = '1';
        // A price that arrived while the item was still being read (`use-buying-prices.ts`, or typed) stays.
        if (!askedOfServer || values.rate === rateAtPick) {
          values.priceListRate = listed ?? '';
          values.rate = rate;
        }
        values[kind.itemAccount] = values[kind.itemAccount] || account;
        values.costCenter =
          values.costCenter ||
          centre ||
          draftRef.current.values.costCenter ||
          '';
        values.itemTaxTemplate = itemTaxTemplate;
        if (imported) {
          values.importDutyRate = values.importDutyRate || '0';
          values.importVatRate = importVatRateText(importTemplate);
        }
        // B20-3: the row follows the item's fixed-asset flag (`fetch_from item_code.is_fixed_asset`) and a purchase row takes the item's
        // category; the card a sale row names stays (the picker offers only the cards of the row's item, the server refuses another).
        const isAsset = found.isFixedAsset === true;
        values.isFixedAsset = isAsset ? 'true' : '';
        if (kind.key === 'purchase')
          values.assetCategory = isAsset ? text(found.assetCategory) : '';
        Object.assign(values, deferredBrought(values));
        return { ...row, values };
      });
      finish(
        {
          ...draftRef.current,
          lines: { ...draftRef.current.lines, items: itemsNow },
        },
        undefined,
        true,
      );
    },
    [kind, company, record, finish, shortEntry],
  );

  /**
   * The end of a row once its start was typed (`service_start_date` handler of transaction.js: start plus the item's months).
   * Turning the switch on by hand fills nothing: ERPNext fills the deferred cells only when the item is picked
   * (`get_item_details`), so a row switched on by hand is filled by the person and the server asks for what is missing.
   */
  const fillDeferred = useCallback(
    async (rowKey: string) => {
      const side = deferredSideOf(kind.key);
      const code = rowsOf(draftRef.current, 'items').find(
        (row) => row.key === rowKey,
      )?.values.itemCode;
      const found = code ? await record('item', code) : undefined;
      if (!found) return;
      const rows = rowsOf(draftRef.current, 'items');
      const current = rows.find((row) => row.key === rowKey);
      if (!current || current.values.itemCode !== code) return;
      const end = endFromStart(
        side,
        found,
        text(current.values.serviceStartDate),
      );
      if (!end) return;
      const patch = { serviceEndDate: end };
      finish(
        {
          ...draftRef.current,
          lines: {
            ...draftRef.current.lines,
            items: rows.map((row) =>
              row.key === rowKey
                ? { ...row, values: { ...row.values, ...patch } }
                : row,
            ),
          },
        },
        undefined,
        true,
      );
    },
    [kind, record, finish],
  );

  /** The switch "Hàng nhập khẩu" was turned on: each row takes the import VAT rate of its item. */
  const fillImportRates = useCallback(async () => {
    for (const { key, values } of rowsOf(draftRef.current, 'items')) {
      const id = values.itemTaxTemplate;
      if (!id) continue;
      const rate = importVatRateText(await record('itemTaxTemplate', id));
      const rows = rowsOf(draftRef.current, 'items');
      const row = rows.find((item) => item.key === key);
      if (!row || !isImportTaxed(draftRef.current.values)) continue;
      if (row.values.importVatRate === rate) continue;
      finish(
        {
          ...draftRef.current,
          lines: {
            ...draftRef.current.lines,
            items: rows.map((item) =>
              item === row
                ? {
                    ...item,
                    values: { ...item.values, importVatRate: rate },
                  }
                : item,
            ),
          },
        },
        undefined,
        true,
      );
    }
  }, [record, finish]);

  /** What a tax template brings: its rows, as the invoice's own. */
  const fillTaxes = useCallback(
    async (id: string) => {
      const found = id ? await record(kind.taxCatalog, id) : undefined;
      if (draftRef.current.values.taxesAndCharges !== id) return;
      const rows = id
        ? (((found?.lines ?? {}) as Record<string, Record_[]>).taxes ?? [])
        : [];
      const skip = new Set([
        'total',
        'netAmount',
        'taxAmountAfterDiscountAmount',
        'baseTaxAmount',
        'baseTotal',
        'baseNetAmount',
        'baseTaxAmountAfterDiscountAmount',
      ]);
      const taxes: LineDraft[] = rows.map((row, index) => ({
        key: `template-tax-${index}`,
        values: Object.fromEntries(
          Object.entries(row)
            .filter(([name]) => !skip.has(name) && name !== 'id')
            .map(([name, value]) => [
              name,
              typeof value === 'boolean' ? String(value) : decimal(value),
            ]),
        ),
      }));
      finish(
        {
          ...draftRef.current,
          lines: { ...draftRef.current.lines, taxes },
        },
        undefined,
        true,
      );
    },
    [kind, record, finish],
  );

  /**
   * Asks which template the tax rules pick for the party, the tax category and the day (`erpnext.accounts.party.set_taxes`),
   * when the party, the tax category or the date changed. A template found different from the invoice's replaces its tax table
   * even when the person edited it (party.py `set_taxes`, then the `taxes_and_charges` handler of transaction.js:2707). Nothing
   * found changes nothing, as ERPNext.
   * `fromParty` is a change of party: the category is then the new party's own.
   */
  const askTaxTemplate = useCallback(
    async (fromParty: boolean) => {
      const values = draftRef.current.values;
      const party = values[kind.party];
      if (!party || !values.postingDate) return;
      // The supplier of imported goods charges no Vietnamese tax: no template is brought in (nhap-khau.md 3.4).
      if (kind.key === 'purchase' && values.isImport === 'true') return;
      const query: Record<string, string> = {
        // The Mua hàng path takes a supplier only and names no party type.
        ...(viaBuying || viaSales
          ? {}
          : { partyType: kind.key === 'sales' ? 'customer' : 'supplier' }),
        party,
        postingDate: values.postingDate,
      };
      // Sent, even empty, when the voucher has a category of its own; a new party brings its own.
      if (!fromParty) query.taxCategory = values.taxCategory ?? '';
      let answer:
        | { taxesAndCharges: string | null; taxCategory: string | null }
        | undefined;
      try {
        answer = (
          await api.request<{
            data: {
              taxesAndCharges: string | null;
              taxCategory: string | null;
            };
          }>({
            path: viaBuying
              ? 'purchasing/taxTemplate'
              : viaSales
                ? 'sales/taxTemplate'
                : 'accounting/taxTemplate',
            query,
          })
        ).data;
      } catch {
        return;
      }
      const now = draftRef.current.values;
      // The person moved on while the answer was on its way.
      if (now[kind.party] !== party || now.postingDate !== values.postingDate)
        return;
      if (kind.key === 'purchase' && now.isImport === 'true') return;
      if (!answer?.taxesAndCharges) return;
      if (answer.taxesAndCharges === now.taxesAndCharges) return;
      finish(
        {
          ...draftRef.current,
          values: {
            ...draftRef.current.values,
            taxesAndCharges: answer.taxesAndCharges,
          },
        },
        undefined,
        true,
      );
      void fillTaxes(answer.taxesAndCharges);
    },
    [api, viaBuying, viaSales, kind, finish, fillTaxes],
  );

  /**
   * ERPNext (transaction.js `currency()` / `set_dynamic_labels`): a change of currency or date fetches the rate of that day;
   * the company currency is 1. A day with no rate leaves the cell empty and says so (the person types it or enters the rate).
   */
  const fillRate = useCallback(
    async (currency: string, date: string) => {
      if (!currency || currency === COMPANY_CURRENCY) {
        setRateMissing(false);
        if (draftRef.current.values.conversionRate !== '1')
          finish(
            {
              ...draftRef.current,
              values: { ...draftRef.current.values, conversionRate: '1' },
            },
            undefined,
            true,
          );
        return;
      }
      const side = kind.key === 'sales' ? 'forSelling' : 'forBuying';
      const answer = await api
        .request<{ data: { rate: number | string } }>({
          path: viaBuying
            ? 'purchasing/exchangeRate'
            : viaSales
              ? 'sales/exchangeRate'
              : 'accounting/exchangeRate',
          query: {
            from: currency,
            to: COMPANY_CURRENCY,
            date,
            ...(viaBuying || viaSales ? {} : { side, forType: kind.type }),
          },
        })
        .then((got) => Number(got.data.rate) || 0)
        .catch(() => 0);
      const now = draftRef.current.values;
      if (now.currency !== currency || now.postingDate !== date) return;
      setRateMissing(answer === 0);
      finish(
        {
          ...draftRef.current,
          values: {
            ...now,
            conversionRate: answer === 0 ? '' : String(answer),
          },
        },
        undefined,
        true,
      );
    },
    [api, viaBuying, viaSales, kind, finish],
  );

  const change = useCallback(
    (next: CatalogDraft) => {
      const before = draftRef.current;
      let manualNow = ctxRef.current.manualSchedule;
      let context = ctxRef.current;
      let values = next.values;
      // The schedule's rows are typed in by the person from here on.
      if (next.lines.paymentSchedule !== before.lines.paymentSchedule) {
        manualNow = true;
      }
      // The due date is the schedule's own while a template builds it; typed over a template of several terms it drops the
      // template (the dates come from the terms), over one term it moves that term's row.
      if (
        values.dueDate !== before.values.dueDate &&
        values.dueDate &&
        before.values.paymentTermsTemplate &&
        values.paymentTermsTemplate === before.values.paymentTermsTemplate
      ) {
        if (terms.length > 1) {
          values = { ...values, paymentTermsTemplate: '' };
          setNotice('templateDropped');
        }
        manualNow = false;
      }
      // ERPNext (stock_controller.js, `setup_posting_date_time_check`): the posting date is locked to today unless "Cho sửa ngày
      // giờ hạch toán" is on, so turning it off puts today back (transaction.js `confirm_posting_date_change`).
      if (
        before.values.setPostingTime === 'true' &&
        values.setPostingTime !== 'true' &&
        values.postingDate !== today()
      )
        values = { ...values, postingDate: today(), postingTime: '' };
      const importTurnedOn =
        kind.key === 'purchase' &&
        values.isImport === 'true' &&
        before.values.isImport !== 'true';
      // A tax template taken from the supplier goes with the switch; rows typed with no template stay.
      if (importTurnedOn && values.taxesAndCharges)
        values = { ...values, taxesAndCharges: '' };
      const templateChanged =
        values.paymentTermsTemplate !== before.values.paymentTermsTemplate;
      if (templateChanged) {
        manualNow = false;
        setNotice(undefined);
      }
      if (manualNow !== ctxRef.current.manualSchedule) {
        setManual(manualNow);
        context = { ...context, manualSchedule: manualNow };
      }
      const draftNext = values === next.values ? next : { ...next, values };
      finish(draftNext, context);

      // What the change brings in, once the record is read.
      if (
        values[kind.party] !== before.values[kind.party] &&
        values[kind.party]
      )
        void fillParty(values[kind.party]).then(() => askTaxTemplate(true));
      else if (
        values.taxCategory !== before.values.taxCategory ||
        values.postingDate !== before.values.postingDate
      )
        void askTaxTemplate(false);
      if (
        values.currency !== before.values.currency ||
        (values.currency &&
          values.currency !== COMPANY_CURRENCY &&
          values.postingDate !== before.values.postingDate)
      )
        void fillRate(values.currency ?? '', values.postingDate ?? '');
      else if (values.conversionRate !== before.values.conversionRate)
        setRateMissing(false);
      if (values.taxesAndCharges !== before.values.taxesAndCharges)
        void fillTaxes(values.taxesAndCharges ?? '');
      if (importTurnedOn) void fillImportRates();
      else if (
        kind.key === 'purchase' &&
        values.isImport !== 'true' &&
        before.values.isImport === 'true'
      )
        void askTaxTemplate(false);
      const had = new Map(
        rowsOf(before, 'items').map((row) => [row.key, row.values]),
      );
      for (const row of rowsOf(draftNext, 'items')) {
        const earlier = had.get(row.key);
        if (row.values.itemCode && row.values.itemCode !== earlier?.itemCode)
          void fillItem(row.key, row.values.itemCode);
        else if (
          row.values.itemCode &&
          row.values.serviceStartDate &&
          row.values.serviceStartDate !== earlier?.serviceStartDate
        )
          void fillDeferred(row.key);
      }
    },
    [
      kind,
      terms.length,
      finish,
      fillParty,
      fillTaxes,
      fillItem,
      fillDeferred,
      askTaxTemplate,
      fillRate,
      fillImportRates,
    ],
  );

  const commit = useCallback((next: CatalogDraft) => finish(next), [finish]);

  // B20-3: a row that starts with only its item (the sale of a card: `?fromAsset`) gets what the item brings, as picking it would.
  const seededRef = useRef(false);
  useEffect(() => {
    if (seededRef.current || !onChange) return;
    seededRef.current = true;
    for (const row of rowsOf(draftRef.current, 'items'))
      if (row.values.itemCode && !row.values.uom)
        void fillItem(row.key, row.values.itemCode);
  }, [fillItem, onChange]);

  const latest = useCallback(() => draftRef.current, []);
  // `change` is made again whenever a step it calls is (the party's, the item's, the tax's): the form hands it to the cells of
  // its line table, which `DocLines` draws again only when something they read changed (`cellDeps`), so what the cells get
  // is one function that calls the newest.
  const changeNow = useLatest(change);
  const stableChange = useCallback(
    (next: CatalogDraft) => changeNow()(next),
    [changeNow],
  );
  return {
    change: stableChange,
    latest,
    refusal,
    manualSchedule: manual,
    terms,
    notice,
    commit,
    rateMissing,
  };
}
