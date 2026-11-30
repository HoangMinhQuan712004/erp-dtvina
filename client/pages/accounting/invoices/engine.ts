import { useApiClient } from '@nocobase/app-client';
import type {
  ItemTaxTemplateRow,
  PaymentTermInput,
  RoundingMethod,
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
import { useListData } from '#hooks/use-list-data';

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { NO_CONTEXT, recalculate, type CalcContext } from './calc.js';
import {
  deferredFromItem,
  deferredSideOf,
  endFromStart,
} from './deferred.js';
import { today } from './draft.js';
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
}

interface CompanyData {
  readonly [name: string]: string | null | undefined;
}

/** The accounting settings and the company, the two things every invoice screen asks. */
export function useInvoiceSettings(): {
  readonly settings: SettingsData;
  readonly company: CompanyData;
  readonly ready: boolean;
} {
  const settings = useListData<{ data: SettingsData }>('accounting/settings');
  const company = useListData<{ data: CompanyData }>('accounting/company');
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
  /**
   * A tax template a tax rule picked that the form did not put in because the person edited the tax table by hand
   * (U11-B12). ERPNext sets it and replaces the table; here the table stays and this is offered ("Dùng mẫu …").
   */
  readonly taxOffer: TaxOffer | undefined;
  /** Takes the offered template: its rows replace the tax table. */
  readonly applyTaxOffer: () => void;
  readonly dismissTaxOffer: () => void;
  /** The rate of the invoice's currency on its date is not entered (`ACCOUNTING_FX_RATE_MISSING`): the rate cell says so. */
  readonly rateMissing: boolean;
}

export interface TaxOffer {
  readonly id: string;
  readonly name: string;
}

/**
 * The columns of a tax row that a template decides, as one text: two tax tables with the same text are the same table. The
 * figures the form works out (amount, total) are left out, so a table the person has not touched is told apart from one they
 * have, whatever the calculation did to its numbers.
 */
export function taxSignature(rows: readonly LineDraft[]): string {
  return JSON.stringify(
    rows.map((row) => {
      const v = row.values;
      return [
        v.chargeType ?? '',
        v.accountHead ?? '',
        v.description ?? '',
        v.rowId ?? '',
        v.category ?? '',
        v.addDeductTax ?? '',
        v.includedInPrintRate ?? '',
        v.costCenter ?? '',
        v.rate ?? '',
        v.chargeType === 'actual' ? (v.taxAmount ?? '') : '',
      ];
    }),
  );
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
  const [taxOffer, setTaxOffer] = useState<TaxOffer>();
  const [rateMissing, setRateMissing] = useState(false);
  // What the tax table looked like when a template last filled it (undefined: not known yet, read at the first need).
  const filledTaxes = useRef<string | undefined>(undefined);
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
    }),
    [kind.key, settings.roundingMethod, itemTax, terms, manual],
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
      const result = recalculate(next, context);
      setRefusal(result.refusal);
      draftRef.current = result.draft;
      changeRef.current?.(result.draft, { before });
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

  // The item tax templates the rows name, read once each.
  const wanted = rowsOf(draft, 'items')
    .map((row) => row.values.itemTaxTemplate ?? '')
    .filter((id) => id && !itemTax[id])
    .join(',');
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    for (const id of new Set(wanted.split(','))) {
      void record('itemTaxTemplate', id).then((found) => {
        if (!live || !found) return;
        const rows =
          ((found.lines ?? {}) as Record<string, Record_[]>).taxes ?? [];
        setItemTax((held) => ({
          ...held,
          [id]: rows.map((row) => ({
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
  }, [wanted, record]);

  // When what the calculation reads arrives (the terms, an item tax template), the figures follow.
  const readyKey = `${terms.length}:${Object.keys(itemTax).join(',')}`;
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
      const list = draftRef.current.values[kind.priceListField];
      if (list) {
        const prices = await record('priceList', list);
        const rows = Object.values(
          (prices?.lines ?? {}) as Record<string, Record_[]>,
        ).flat();
        listed = decimal(rows.find((row) => text(row.item) === id)?.price);
      }
      const rate = listed || decimal(found.standardPrice);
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
        values.qty = values.qty || '1';
        values.conversionFactor = '1';
        values.priceListRate = listed ?? '';
        values.rate = rate;
        values[kind.itemAccount] = values[kind.itemAccount] || account;
        values.costCenter =
          values.costCenter ||
          centre ||
          draftRef.current.values.costCenter ||
          '';
        values.itemTaxTemplate = text(taxRow?.itemTaxTemplate);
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
    [kind, company, record, finish],
  );

  /**
   * The deferred cells of a row from its item once the row's switch was turned on by hand (`turnedOn`: the account, the start and
   * the end, as the item's pick brings them) or its start was typed (the end follows: `service_start_date` of transaction.js).
   */
  const fillDeferred = useCallback(
    async (rowKey: string, turnedOn: boolean) => {
      const side = deferredSideOf(kind.key);
      const code = rowsOf(draftRef.current, 'items').find(
        (row) => row.key === rowKey,
      )?.values.itemCode;
      const found = code ? await record('item', code) : undefined;
      if (!found) return;
      const itemDefaults = firstLine(found, 'itemDefaults');
      const itemGroup = text(found.itemGroup);
      const group =
        itemGroup && !text(itemDefaults?.[side.account])
          ? await record('itemGroup', itemGroup)
          : undefined;
      const rows = rowsOf(draftRef.current, 'items');
      const current = rows.find((row) => row.key === rowKey);
      if (!current || current.values.itemCode !== code) return;
      let patch: Record<string, string> = {};
      if (turnedOn) {
        if (current.values[side.flag] !== 'true') return;
        patch = deferredFromItem({
          side,
          row: current.values,
          item: found,
          itemAccount: text(itemDefaults?.[side.account]),
          groupAccount: text(
            firstLine(group ?? {}, 'itemGroupDefaults')?.[side.account],
          ),
          companyAccount: text(company[side.companyAccount]),
          postingDate: text(draftRef.current.values.postingDate) || today(),
          force: true,
        });
      } else {
        const end = endFromStart(
          side,
          found,
          text(current.values.serviceStartDate),
        );
        if (end) patch = { serviceEndDate: end };
      }
      if (!Object.keys(patch).length) return;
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
    [kind, company, record, finish],
  );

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
      filledTaxes.current = taxSignature(taxes);
      setTaxOffer(undefined);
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

  /** Whether the person has edited the tax table: it holds rows other than the ones a template last filled. */
  const taxesEdited = useCallback((): boolean => {
    const rows = rowsOf(draftRef.current, 'taxes');
    if (filledTaxes.current === undefined)
      filledTaxes.current = draftRef.current.values.taxesAndCharges
        ? taxSignature(rows)
        : '';
    return rows.length > 0 && taxSignature(rows) !== filledTaxes.current;
  }, []);

  /**
   * Asks which template the tax rules pick for the party, the tax category and the day (`erpnext.accounts.party.set_taxes`),
   * when the party, the tax category or the date changed. A template found is put in only while the tax table is the one a
   * template made (or empty); an edited table is kept and the template is offered. Nothing found changes nothing, as ERPNext.
   * `fromParty` is a change of party: the category is then the new party's own.
   */
  const askTaxTemplate = useCallback(
    async (fromParty: boolean) => {
      const values = draftRef.current.values;
      const party = values[kind.party];
      if (!party || !values.postingDate) return;
      const query: Record<string, string> = {
        partyType: kind.key === 'sales' ? 'customer' : 'supplier',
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
          }>({ path: 'accounting/taxTemplate', query })
        ).data;
      } catch {
        return;
      }
      const now = draftRef.current.values;
      // The person moved on while the answer was on its way.
      if (now[kind.party] !== party || now.postingDate !== values.postingDate)
        return;
      if (!answer?.taxesAndCharges) {
        setTaxOffer(undefined);
        return;
      }
      if (answer.taxesAndCharges === now.taxesAndCharges && !taxesEdited()) {
        setTaxOffer(undefined);
        return;
      }
      if (taxesEdited()) {
        const found = await record(kind.taxCatalog, answer.taxesAndCharges);
        setTaxOffer({
          id: answer.taxesAndCharges,
          name: text(found?.name) || answer.taxesAndCharges,
        });
        return;
      }
      setTaxOffer(undefined);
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
    [api, kind, record, finish, fillTaxes, taxesEdited],
  );

  const applyTaxOffer = useCallback(() => {
    const offer = taxOffer;
    if (!offer) return;
    setTaxOffer(undefined);
    finish(
      {
        ...draftRef.current,
        values: { ...draftRef.current.values, taxesAndCharges: offer.id },
      },
      undefined,
      true,
    );
    void fillTaxes(offer.id);
  }, [taxOffer, finish, fillTaxes]);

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
          path: 'accounting/exchangeRate',
          query: {
            from: currency,
            to: COMPANY_CURRENCY,
            date,
            side,
            forType: kind.type,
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
    [api, kind, finish],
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
      const had = new Map(
        rowsOf(before, 'items').map((row) => [row.key, row.values]),
      );
      for (const row of rowsOf(draftNext, 'items')) {
        const earlier = had.get(row.key);
        if (row.values.itemCode && row.values.itemCode !== earlier?.itemCode)
          void fillItem(row.key, row.values.itemCode);
        else if (row.values.itemCode) {
          const side = deferredSideOf(kind.key);
          if (
            row.values[side.flag] === 'true' &&
            earlier?.[side.flag] !== 'true'
          )
            void fillDeferred(row.key, true);
          else if (
            row.values.serviceStartDate &&
            row.values.serviceStartDate !== earlier?.serviceStartDate
          )
            void fillDeferred(row.key, false);
        }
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
    ],
  );

  const commit = useCallback((next: CatalogDraft) => finish(next), [finish]);

  return {
    change,
    refusal,
    manualSchedule: manual,
    terms,
    notice,
    commit,
    taxOffer,
    applyTaxOffer,
    dismissTaxOffer: () => setTaxOffer(undefined),
    rateMissing,
  };
}
