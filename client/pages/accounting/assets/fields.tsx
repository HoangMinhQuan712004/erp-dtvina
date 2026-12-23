import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';

import { useFeatureOff } from '#lib/features';
import { DocField, type DocError } from '#components/document-form';

import type { LineDraft } from '../../catalogs/form-model.js';
import { ChoiceField } from '../../catalogs/inputs.js';
import { LinesEditor } from '../../catalogs/lines-editor.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import { useScreenCells } from '../doc-screen/cells.js';
import { ScreenFrame, type FrameField } from '../doc-screen/screen-frame.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { CARD_BOOK_RULES } from './book-rules.js';
import { CARD_BOOKS_SPEC } from './books.js';
import { AssetImageField } from './asset-image-field.js';
import { AfterApprovalField } from '../maintenance/after-approval.js';
import { CapitalizeNotice } from './capitalize-notice.js';
import { ASSET_BOOKS, ASSET_KEY } from './model.js';
import { PersonCell, UnitCell } from './people.js';
import { RecordPicker } from './record-picker.js';
import { ShortAssetDraft } from './short-form.js';

/** What `GET /api/assets/defaults` answers (the rows are the category's, as a new card takes them). */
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
  const short = useFeatureOff('fullEntry');
  const booksOff = useFeatureOff('accounting');
  const { onChange } = props;
  // A draft of the short edition without Kế toán is written on the same fields as "Thêm tài sản".
  return short && booksOff && onChange ? (
    <ShortAssetDraft {...props} onChange={onChange} />
  ) : (
    <FullAssetFields {...props} />
  );
}

function FullAssetFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const booksOff = useFeatureOff('accounting');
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
        path: 'assets/defaults',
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
        {/* The card's own state is a chip of the header (ASSET_SCREEN.stateBadge), never in the body. */}
        <CapitalizeNotice
          id={recordId ?? ''}
          draft={documentStatus === 'draft'}
          assetType={values.assetType ?? ''}
        />
      </div>
    ) : null;

  const costView = !editing;
  const group = (key: 'money' | 'accounting' | 'other'): string =>
    t(`doc.screenGroups.${key}`);
  const insured = [
    'policyNumber',
    'insurer',
    'insuredValue',
    'insuranceStartDate',
    'insuranceEndDate',
    'comprehensiveInsurance',
  ].some((name) => (values[name] ?? '').trim());

  const person = (
    <DocField
      name='custodian'
      label={cells.label('custodian')}
      view={!editing}
      htmlFor={`${idPrefix}-custodian`}
    >
      <PersonCell
        source='documents/asset/options/custodian'
        id={`${idPrefix}-custodian`}
        label={cells.label('custodian')}
        value={values.custodian ?? ''}
        names={people}
        onChange={editing ? (next) => apply({ custodian: next }) : undefined}
      />
    </DocField>
  );
  const department = (
    <DocField
      name='department'
      label={cells.label('department')}
      view={!editing}
      htmlFor={`${idPrefix}-department`}
    >
      <UnitCell
        id={`${idPrefix}-department`}
        label={cells.label('department')}
        value={values.department ?? ''}
        names={units}
        onChange={editing ? (next) => apply({ department: next }) : undefined}
      />
    </DocField>
  );
  // The picker is drawn by hand, so it follows the features' hidden fields itself: without Kế toán `asset.purchaseInvoice` is hidden
  // (features/manifest.ts, "Tài sản không kế toán", docs/design/tai-san-khong-ke-toan.md 4.2 to 4.7) and its field is missing from the
  // description. Drawn anyway it had no title (the raw name "purchaseInvoice") and picked an invoice the card then refused.
  const purchaseInvoice =
    cells.field('purchaseInvoice') &&
    !composite &&
    !existing &&
    (editing || values.purchaseInvoice) ? (
      <DocField
        name='purchaseInvoice'
        label={cells.label('purchaseInvoice')}
        view={!editing}
        htmlFor={`${idPrefix}-purchaseInvoice`}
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
    ) : null;
  const maintenance =
    editing || !documentApproved || !recordId ? (
      cells.headSwitch('maintenanceRequired', {})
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
    );
  const own = (
    name: string,
    node: ReactNode,
    text: string | undefined,
  ): FrameField => ({ name, node, text: text ?? '' });

  return (
    <ScreenFrame
      cells={cells}
      editing={editing}
      problems={problems}
      errors={errors}
      saveLabel={t('accounting.assetScreen.save')}
      bar={bar}
      // The state chip and the capitalisation notice are not fields: under the tabs (strip), so the band stays two rows (rule 37).
      strip={strip}
      // Rule 37: six required fields, so two rows: the item, its name, the place and the kind of card; then the two days and the
      // net amount.
      band={[
        {
          name: 'itemCode',
          options: { required: true, after: (value) => onItem(value) },
        },
        // A card without an item box names the machine itself.
        ...(hasItem || values.assetName || !cells.field('itemCode')
          ? [{ name: 'assetName', options: { required: true } }]
          : []),
        { name: 'location', options: { required: true } },
        // The kind of card (new, existing, composite) is the books' (hidden while Kế toán is off).
        ...(!booksOff && (editing || values.assetType)
          ? [
              own(
                'assetType',
                <DocField
                  name='assetType'
                  label={cells.label('assetType')}
                  htmlFor={`${idPrefix}-assetType`}
                  error={problems.assetType}
                >
                  <ChoiceField
                    id={`${idPrefix}-assetType`}
                    label={cells.label('assetType')}
                    value={values.assetType ?? ''}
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
                        ...(next === 'compositeAsset' ||
                        next === 'existingAsset'
                          ? { purchaseInvoice: '' }
                          : {}),
                      })
                    }
                  />
                </DocField>,
                (cells.field('assetType')?.options ?? [])
                  .filter((option) => option.value === values.assetType)
                  .map((option) => t(option.title))[0],
              ),
            ]
          : []),
        { name: 'purchaseDate', options: { required: true } },
        {
          name: 'availableForUseDate',
          // asset.json `mandatory_depends_on`: a composite card and its components are given the day when they are approved.
          options: { required: !composite && !component },
        },
        {
          name: 'netPurchaseAmount',
          options: {
            unit: 'money',
            // asset.json: a composite card takes its cost from its capitalisations, so the cell is read only and not required.
            required: !composite,
            readOnly: composite,
            after: (value) => onNet(value),
          },
        },
      ]}
      groups={[
        {
          key: 'money',
          title: group('money'),
          summary: true,
          fields: costView
            ? [
                { name: 'additionalAssetCost', options: { unit: 'money' } },
                { name: 'valueAdjustmentAmount', options: { unit: 'money' } },
                { name: 'totalAssetCost', options: { unit: 'money' } },
                { name: 'valueAfterDepreciation', options: { unit: 'money' } },
              ]
            : [],
        },
        {
          key: 'accounting',
          // With Kế toán off the group holds the category alone: it is not "Kế toán".
          title: booksOff ? t('assetsOwn.classGroup') : group('accounting'),
          fields: [
            'costCenter',
            ...(values.assetCategory
              ? [{ name: 'assetCategory', options: { readOnly: true } }]
              : []),
            own('purchaseInvoice', purchaseInvoice, values.purchaseInvoice),
            ...dimensions.map((item) => ({
              name: item.fieldname,
              options: { label: item.label },
            })),
          ],
        },
        {
          key: 'depreciation',
          title: booksOff
            ? t('assetsOwn.maintenanceGroup')
            : t('accounting.assetUi.depreciation'),
          fields: [
            {
              name: 'calculateDepreciation',
              switch: true,
              options: {
                // asset.json `read_only_depends_on`: a composite card that has no cost yet, and a component, do not choose it.
                readOnly:
                  (composite && !isFilled(values.netPurchaseAmount)) ||
                  component,
                after: (value: string) => onCalculate(value === 'true'),
              },
            },
            ...(existing
              ? [
                  {
                    name: 'openingAccumulatedDepreciation',
                    options: { unit: 'money' as const },
                  },
                  {
                    name: 'openingNumberOfBookedDepreciations',
                    options: { unit: 'rate' as const },
                  },
                ]
              : []),
            ...(existing && !calculates
              ? [{ name: 'isFullyDepreciated', switch: true as const }]
              : []),
            own(
              'maintenanceRequired',
              maintenance,
              values.maintenanceRequired === 'true'
                ? t('accounting.repostScreen.yes')
                : '',
            ),
          ],
        },
        {
          key: 'holder',
          title: t('accounting.assetUi.more'),
          // A person's or a unit's name does not fit beside its label in the narrow column: label above (rule 22).
          stacked: true,
          fields: [
            own('custodian', person, values.custodian),
            own('department', department, values.department),
            'serialNumber',
            'manufacturer',
            ...(cells.field('image')
              ? [
                  own(
                    'image',
                    <DocField
                      name='image'
                      label={cells.label('image')}
                      view={!editing}
                      htmlFor={`${idPrefix}-image`}
                      error={problems.image}
                    >
                      <AssetImageField
                        id={`${idPrefix}-image`}
                        label={cells.label('image')}
                        value={values.image ?? ''}
                        onChange={
                          editing || documentStatus === 'submitted'
                            ? (next) => apply({ image: next })
                            : undefined
                        }
                      />
                    </DocField>,
                    values.image,
                  ),
                ]
              : []),
          ],
        },
        {
          key: 'insurance',
          title: t('accounting.assetUi.insurance'),
          filled: insured || editing,
          fields: [
            'policyNumber',
            'insurer',
            'insuranceStartDate',
            'insuranceEndDate',
            'insuredValue',
            'comprehensiveInsurance',
          ],
        },
        {
          key: 'other',
          title: group('other'),
          fields: [
            { name: 'assetQuantity', options: { unit: 'rate' } },
            ...(costView ? ['disposalDate'] : []),
          ],
        },
      ]}
      lines={
        calculates && bookLine ? (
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
        ) : undefined
      }
    />
  );
}
