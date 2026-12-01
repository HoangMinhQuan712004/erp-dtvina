import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement } from 'react';

import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocGrid,
  DocFold,
  DocSection,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { LinesEditor } from '../../catalogs/lines-editor.js';
import { DimensionsFold } from '../dimensions/dimensions-fold.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { CARD_BOOK_RULES } from './book-rules.js';
import { CARD_BOOKS_SPEC } from './books.js';
import { AfterApprovalField } from '../maintenance/after-approval.js';
import { CapitalizeNotice } from './capitalize-notice.js';
import { ASSET_BOOKS, ASSET_KEY } from './model.js';
import { PersonCell, UnitCell } from './people.js';
import { RecordPicker } from './record-picker.js';
import { AssetStatusBadge } from './status.js';

/** What `GET /api/accounting/assetDefaults` answers (the rows are the category's, as a new card takes them). */
interface Defaults {
  readonly itemName: string;
  readonly assetCategory: string;
  readonly financeBooks: readonly Record<string, unknown>[];
}

const plain = (value: unknown): string =>
  value === null || value === undefined
    ? ''
    : typeof value === 'string'
      ? value
      : typeof value === 'number' || typeof value === 'boolean'
        ? String(value)
        : '';

/** The rows the category gives a new card, as the form holds them. */
function rowsOf(defaults: Defaults): LineDraft[] {
  return defaults.financeBooks.map((row, index) => ({
    key: `new-${Date.now()}-${index}`,
    values: Object.fromEntries(
      Object.entries(row).map(([name, value]) => [name, plain(value)]),
    ),
  }));
}

const isFilled = (value: string | undefined): boolean =>
  Boolean(value && !/^-?0+(\.0+)?$/u.test(value.trim()));

/**
 * The form of a fixed asset card in the order of asset.json: the item (it names the category and the card's name), the place, what the
 * card is (bought new or already in use) and whether it is depreciated; the purchase and the date it is ready for use; the net purchase
 * amount; then the depreciation (the opening figures of an asset already in use, and the books). The rest (cost centre, person,
 * unit, insurance) is a group closed until asked.
 *
 * What ERPNext does when the item, the net amount or "Tính khấu hao" change (asset.js `item_code`, `net_purchase_amount`,
 * `calculate_depreciation`): with an item, a depreciating card and an amount, the books are the category's rows
 * (`assetDefaults`); otherwise they are cleared; a card that already has rows keeps them when only the amount changes (the rate
 * is worked out again by the server when the card is saved).
 */
export function AssetFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    refs,
    record,
    recordId,
    people,
    units,
  } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: ASSET_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const rows = draft.lines[ASSET_BOOKS] ?? [];
  // The newest draft, for the answers that come late. A plain holder (not a ref) so a handler passed to the cells may read it.
  const [latest] = useState(() => ({ current: draft }));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- the holder is a ref in all but name: the lint reads a ref in a handler as a read during render
    latest.current = draft;
  });

  const { active: dimensions } = useDimensions();
  const saved = Boolean(recordId);
  const documentStatus = textOf(record?.status, 'draft');
  const assetStatus = textOf(record?.assetStatus);
  const documentApproved = documentStatus === 'approved';
  const existing = values.assetType === 'existingAsset';
  // asset.json `asset_type`: a composite asset is built by capitalisations (its cost starts at nothing); a component is one of its parts.
  const composite = values.assetType === 'compositeAsset';
  const component = values.assetType === 'compositeComponent';
  const calculates = values.calculateDepreciation === 'true';
  const hasItem = Boolean(values.itemCode);

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
    }),
  );

  /** Writes a change on top of the newest draft (an answer that comes late must not undo what was typed meanwhile). */
  const apply = (
    patch: Readonly<Record<string, string>>,
    books?: readonly LineDraft[],
  ): void => {
    const current = latest.current;
    onChange?.({
      ...current,
      values: { ...current.values, ...patch },
      lines: books ? { ...current.lines, [ASSET_BOOKS]: books } : current.lines,
    });
  };

  /** `set_finance_book`: asks the server what a card of this item and this amount takes, and keeps the answer only if it still fits. */
  const fetchDefaults = async (
    item: string,
    net: string,
    options: { readonly name: boolean; readonly books: boolean },
  ): Promise<void> => {
    try {
      const { data } = await api.request<{ data: Defaults }>({
        path: 'accounting/assetDefaults',
        query: { itemCode: item, netPurchaseAmount: net || '0' },
      });
      const now = latest.current.values;
      if (now.itemCode !== item) return;
      apply(
        {
          ...(options.name
            ? {
                itemName: data.itemName,
                assetName: data.itemName,
                assetCategory: data.assetCategory,
              }
            : {}),
        },
        options.books && (now.netPurchaseAmount ?? '') === net
          ? rowsOf(data)
          : undefined,
      );
    } catch {
      // The item is not a fixed asset item (or the person may not make cards): the item cell's own check says it on save.
    }
  };

  const onItem = (item: string): void => {
    const current = latest.current.values;
    const wantBooks =
      item !== '' &&
      current.calculateDepreciation === 'true' &&
      isFilled(current.netPurchaseAmount);
    apply(
      {
        itemCode: item,
        ...(item === ''
          ? { assetName: '', itemName: '', assetCategory: '' }
          : {}),
      },
      wantBooks ? undefined : [],
    );
    if (item)
      void fetchDefaults(item, current.netPurchaseAmount ?? '', {
        name: true,
        books: wantBooks,
      });
  };

  const onNet = (net: string): void => {
    apply({ netPurchaseAmount: net });
    const current = latest.current;
    if (
      (current.lines[ASSET_BOOKS] ?? []).length === 0 &&
      current.values.itemCode &&
      current.values.calculateDepreciation === 'true' &&
      isFilled(net)
    )
      void fetchDefaults(current.values.itemCode, net, {
        name: false,
        books: true,
      });
  };

  const onCalculate = (on: boolean): void => {
    const current = latest.current.values;
    // "Is Fully Depreciated" is read only while depreciation is calculated, so it is kept off.
    apply(
      {
        calculateDepreciation: on ? 'true' : 'false',
        ...(on && current.isFullyDepreciated === 'true'
          ? { isFullyDepreciated: 'false' }
          : {}),
      },
      on && current.itemCode && isFilled(current.netPurchaseAmount)
        ? undefined
        : [],
    );
    if (on && current.itemCode && isFilled(current.netPurchaseAmount))
      void fetchDefaults(current.itemCode, current.netPurchaseAmount ?? '', {
        name: false,
        books: true,
      });
  };

  const bookLine = description.lines.find((line) => line.key === ASSET_BOOKS);

  const strip =
    saved && assetStatus ? (
      <div
        data-slot='asset-state'
        data-asset-status={assetStatus}
        className='grid gap-3'
      >
        {/* The header already shows draft, approved and cancelled; the card's own state is shown only when it says more. */}
        {['draft', 'submitted', 'cancelled'].includes(assetStatus) ? null : (
          <div className='flex flex-wrap items-center gap-2'>
            <AssetStatusBadge status={assetStatus} />
          </div>
        )}
        <CapitalizeNotice
          id={recordId ?? ''}
          draft={documentStatus === 'draft'}
          assetType={values.assetType ?? ''}
        />
      </div>
    ) : null;

  const costView = !editing;

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          {strip}
          <DocGrid>
            {cells.head('itemCode', {
              span: 2,
              required: true,
              after: (value) => onItem(value),
            })}
            {hasItem || values.assetName
              ? cells.head('assetName', { span: 2, required: true })
              : null}
            {cells.head('location', { span: 2, required: true })}
            {/* Asked by the server unless the company names a depreciation cost centre (asset.py `validate_cost_center`), so it is in the open, not in the fold. */}
            {cells.head('costCenter', { span: 2 })}
            {values.assetCategory
              ? cells.head('assetCategory', { span: 2, readOnly: true })
              : null}
            {editing || values.assetType ? (
              <DocField
                name='assetType'
                label={cells.label('assetType')}
                view={!editing}
                htmlFor={`${idPrefix}-assetType`}
                span={2}
                error={problems.assetType}
              >
                <ChoiceField
                  id={`${idPrefix}-assetType`}
                  label={cells.label('assetType')}
                  value={values.assetType ?? ''}
                  disabled={!editing}
                  clearable
                  placeholder={t('accounting.assetAdjust.assetTypeNone')}
                  options={(cells.field('assetType')?.options ?? []).map(
                    (option) => ({
                      value: option.value,
                      label: t(option.title),
                    }),
                  )}
                  onChange={(next) =>
                    // asset.js `toggle_reference_doc`: a composite or an existing asset names no purchase invoice.
                    apply({
                      assetType: next,
                      ...(next === 'compositeAsset' || next === 'existingAsset'
                        ? { purchaseInvoice: '' }
                        : {}),
                    })
                  }
                />
              </DocField>
            ) : null}
            {cells.headSwitch('calculateDepreciation', {
              span: 2,
              // asset.json `read_only_depends_on`: a composite card that has no cost yet, and a component, do not choose it.
              readOnly:
                (composite && !isFilled(values.netPurchaseAmount)) ||
                component,
              after: (value) => onCalculate(value === 'true'),
            })}
            {/* asset.json `maintenance_required` (`allow_on_submit`): a draft card sets it as any cell; an approved one changes it
                with its own save (F100). */}
            {editing || !documentApproved || !recordId ? (
              cells.headSwitch('maintenanceRequired', { span: 2 })
            ) : (
              <AfterApprovalField
                type={ASSET_KEY}
                recordId={recordId}
                name='maintenanceRequired'
                kind='switch'
                label={cells.label('maintenanceRequired')}
                stored={values.maintenanceRequired === 'true' ? 'true' : 'false'}
                {...(props.onReload ? { onReload: props.onReload } : {})}
              />
            )}
          </DocGrid>
          <DocSection title={t('accounting.assetUi.purchase')}>
            <DocGrid>
              {/* asset.json `purchase_invoice` depends_on: not a composite or an existing asset; read only once approved (asset.js
                  `toggle_reference_doc`). The row (`purchase_invoice_item`, hidden in ERPNext) is the server's: the first row of the item with room. */}
              {!composite && !existing && (editing || values.purchaseInvoice) ? (
                <DocField
                  name='purchaseInvoice'
                  label={cells.label('purchaseInvoice')}
                  view={!editing}
                  htmlFor={`${idPrefix}-purchaseInvoice`}
                  span={2}
                  error={problems.purchaseInvoice}
                >
                  <RecordPicker
                    id={`${idPrefix}-purchaseInvoice`}
                    type='purchaseInvoice'
                    label={cells.label('purchaseInvoice')}
                    placeholder={t('accounting.assetRepairScreen.pickInvoice')}
                    searchLabel={t('accounting.assetRepairScreen.searchInvoice')}
                    emptyText={t('accounting.assetRepairScreen.noInvoice')}
                    value={values.purchaseInvoice ?? ''}
                    invalid={Boolean(problems.purchaseInvoice)}
                    disabled={!editing}
                    onPick={(next) => apply({ purchaseInvoice: next })}
                  />
                </DocField>
              ) : null}
              {cells.head('purchaseDate', { span: 1, required: true })}
              {cells.head('availableForUseDate', {
                span: 1,
                // asset.json `mandatory_depends_on`: a composite card and its components are given the day when they are approved.
                required: !composite && !component,
              })}
              {cells.head('netPurchaseAmount', {
                span: 2,
                unit: 'money',
                // asset.json: a composite card takes its cost from its capitalisations, so the cell is read only and not required.
                required: !composite,
                readOnly: composite,
                after: (value) => onNet(value),
              })}
              {cells.head('assetQuantity', { span: 1, unit: 'rate' })}
              {costView
                ? cells.head('additionalAssetCost', { span: 1, unit: 'money' })
                : null}
              {costView
                ? cells.head('valueAdjustmentAmount', {
                    span: 1,
                    unit: 'money',
                  })
                : null}
              {costView
                ? cells.head('totalAssetCost', { span: 1, unit: 'money' })
                : null}
              {costView
                ? cells.head('valueAfterDepreciation', {
                    span: 1,
                    unit: 'money',
                  })
                : null}
              {costView ? cells.head('disposalDate', { span: 1 }) : null}
            </DocGrid>
          </DocSection>
          {calculates || existing ? (
            <DocSection title={t('accounting.assetUi.depreciation')}>
              <DocGrid>
                {existing
                  ? cells.head('openingAccumulatedDepreciation', {
                      span: 2,
                      unit: 'money',
                    })
                  : null}
                {existing
                  ? cells.head('openingNumberOfBookedDepreciations', {
                      span: 2,
                      unit: 'rate',
                    })
                  : null}
                {existing && !calculates
                  ? cells.headSwitch('isFullyDepreciated', { span: 2 })
                  : null}
              </DocGrid>
              {calculates && bookLine ? (
                <div className='grid min-w-0 gap-2' data-slot='asset-books'>
                  <LinesEditor
                    spec={CARD_BOOKS_SPEC}
                    place={{ module: 'accounting' }}
                    catalog={ASSET_KEY}
                    line={bookLine}
                    rows={rows}
                    onChange={
                      onChange
                        ? (next) =>
                            onChange({
                              ...draft,
                              lines: { ...draft.lines, [ASSET_BOOKS]: next },
                            })
                        : undefined
                    }
                    problems={problems}
                    refs={refs}
                    rules={CARD_BOOK_RULES}
                    parent={values}
                  />
                </div>
              ) : null}
            </DocSection>
          ) : null}
          {/* The accounting dimensions of the card (U-B20-2): its depreciation entries carry them, like every voucher's. */}
          <DimensionsFold
            dimensions={dimensions}
            hasProject={false}
            values={values}
            view={!editing}
            failed={(names) => names.some((name) => Boolean(problems[name]))}
            cell={(name, options) =>
              cells.head(name, { span: options.span, label: options.label })
            }
          />
          <MoreFold
            cells={cells}
            editing={editing}
            values={values}
            idPrefix={idPrefix}
            people={people}
            units={units}
            onChange={(patch) => apply(patch)}
          />
        </div>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: t('accounting.assetScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}

/** "Thông tin khác": cost centre, the person and the department that hold the asset, the insurance. */
function MoreFold({
  cells,
  editing,
  values,
  idPrefix,
  people,
  units,
  onChange,
}: {
  readonly cells: ReturnType<typeof useScreenCells>;
  readonly editing: boolean;
  readonly values: CatalogDraft['values'];
  readonly idPrefix: string;
  readonly people?: Readonly<Record<string, string>>;
  readonly units?: Readonly<Record<string, string>>;
  readonly onChange: (patch: Readonly<Record<string, string>>) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const insured = [
    'policyNumber',
    'insurer',
    'insuredValue',
    'insuranceStartDate',
    'insuranceEndDate',
    'comprehensiveInsurance',
  ].some((name) => (values[name] ?? '').trim());
  const held = [values.custodian, values.department].some(Boolean);
  const person = (name: 'custodian'): ReactElement | null => {
    if (!editing && !values[name]) return null;
    return (
      <DocField
        name={name}
        label={cells.label(name)}
        view={!editing}
        htmlFor={`${idPrefix}-${name}`}
        span={2}
      >
        <PersonCell
          source='documents/asset/options/custodian'
          id={`${idPrefix}-${name}`}
          label={cells.label(name)}
          value={values[name] ?? ''}
          names={people}
          onChange={editing ? (next) => onChange({ [name]: next }) : undefined}
        />
      </DocField>
    );
  };
  const department =
    editing || values.department ? (
      <DocField
        name='department'
        label={cells.label('department')}
        view={!editing}
        htmlFor={`${idPrefix}-department`}
        span={2}
      >
        <UnitCell
          id={`${idPrefix}-department`}
          label={cells.label('department')}
          value={values.department ?? ''}
          names={units}
          onChange={
            editing ? (next) => onChange({ department: next }) : undefined
          }
        />
      </DocField>
    ) : null;
  if (!editing && !held && !insured) return null;
  return (
    <div className='grid gap-3'>
      <DocFold
        title={t('accounting.assetUi.more')}
        summary={undefined}
        defaultOpen={held}
        view={!editing}
        empty={!held}
      >
        <DocGrid>
          {person('custodian')}
          {department}
        </DocGrid>
      </DocFold>
      <DocFold
        title={t('accounting.assetUi.insurance')}
        defaultOpen={insured}
        view={!editing}
        empty={!insured}
      >
        <DocGrid>
          {cells.head('policyNumber', { span: 2 })}
          {cells.head('insurer', { span: 2 })}
          {cells.head('insuranceStartDate', { span: 1 })}
          {cells.head('insuranceEndDate', { span: 1 })}
          {cells.head('insuredValue', { span: 2 })}
          {cells.head('comprehensiveInsurance', { span: 4 })}
        </DocGrid>
      </DocFold>
    </div>
  );
}
