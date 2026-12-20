import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Link } from 'react-router';
import { useMemo, type ReactElement, type ReactNode } from 'react';

import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocSection,
  DocumentFrame,
  DocView,
  focusDocField,
  useOpenRowControl,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { PropertyGroup, ReadRow } from '#components/record-frame/groups';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Switch } from '#components/ui/switch';
import { useLatest } from '#hooks/use-latest';
import { useListData } from '#hooks/use-list-data';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { UserPicker } from '../../settings/organization/user-picker.js';
import { fieldId } from '../../catalogs/noun.js';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { useCatalogRows } from '../catalog-rows.js';
import { voucherPath } from '../reports/model.js';
import { INSPECTED_VOUCHERS, QUALITY_KEY } from './config.js';
import { outOfRange, sampleColumns, standardText } from './model.js';
import { ResultText } from './result-text.js';

export interface QualityFieldsProps {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  /** The names of the people on the record (`bundle.refs.users`). */
  readonly users?: Readonly<Record<string, string>>;
  readonly idPrefix: string;
  readonly status: string;
  readonly bar?: {
    readonly onSave: () => void;
    readonly busy?: boolean;
    readonly edited: number;
    readonly onDiscard?: () => void;
    readonly pageSaves?: boolean;
  };
  readonly facts?: readonly DocMetaItem[];
  readonly cancelledNote?: ReactNode;
}

const TYPES = ['Incoming', 'Outgoing', 'InProcess'] as const;

/**
 * The quality inspection as one frame (docs/design/kho-ui-k57.md, mục 7; mock chat-luong.html `kn-nhap`, `kn`, `kn-dat`): the voucher and
 * the item above, the parameters of the template with a box per sample, the result worked out by the server on saving. The right column
 * holds the template, the sample size, the people and the result.
 */
export function QualityFields({
  description,
  draft,
  onChange,
  problems,
  refs,
  users,
  idPrefix,
  status,
  bar,
  facts,
  cancelledNote,
}: QualityFieldsProps): ReactElement {
  const { t } = useTranslation();
  const values = draft.values;
  const rows = useMemo(() => draft.lines.readings ?? [], [draft.lines]);
  const live = Boolean(onChange) && status === 'draft';
  const openRow = useOpenRowControl();
  const draftNow = useLatest(draft);
  const parameters = useCatalogRows('qualityInspectionParameter');
  const templates = useCatalogRows('qualityInspectionTemplate');
  const voucherType = values.referenceType ?? '';
  const vouchers = useListData<{
    data: { items: readonly { id: string; number?: string }[] };
  }>(
    `documents/${encodeURIComponent(voucherType || 'purchaseReceipt')}/records?limit=100`,
    { remember: true, active: live && Boolean(voucherType) },
  );

  const byName = useMemo(
    () => new Map(description.fields.map((field) => [field.name, field])),
    [description],
  );
  const label = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };
  const commit = (next: CatalogDraft): void => onChange?.(next);
  const set = (name: string, value: string): void => {
    const now = draftNow();
    commit({ ...now, values: { ...now.values, [name]: value } });
  };
  const setRows = (next: readonly LineDraft[]): void => {
    const now = draftNow();
    commit({ ...now, lines: { ...now.lines, readings: next } });
  };
  const patchRow = (key: string, name: string, value: string): void =>
    setRows(
      (draftNow().lines.readings ?? []).map((row) =>
        row.key === key
          ? { ...row, values: { ...row.values, [name]: value } }
          : row,
      ),
    );
  const nameOf = (row: LineDraft): string =>
    parameters.name(row.values.specification) ||
    refs?.qualityInspectionParameter?.[row.values.specification ?? '']?.name ||
    '';
  const columnsShown = sampleColumns(values.sampleSize);
  const manualRow = (row: LineDraft): boolean =>
    row.values.manualInspection === 'true';

  // ---- Errors ---------------------------------------------------------------------------------------------------------------
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.readings\.(\d+)\.(.+)$/u.exec(path);
    if (line) {
      const row = rows[Number(line[1])];
      return {
        field: row?.key ?? path,
        label: t('stockQuality.errors.row', {
          row: Number(line[1]) + 1,
          name: row ? nameOf(row) : '',
          message,
        }),
        reveal: () => {
          if (row) openRow.set(row.key);
        },
      };
    }
    return {
      field: path,
      label: `${byName.has(path) ? label(path) : path}: ${message}`,
    };
  });
  const rowErrors: Record<string, string> = {};
  for (const [path, message] of Object.entries(problems)) {
    const line = /^lines\.readings\.(\d+)\./u.exec(path);
    const row = line ? rows[Number(line[1])] : undefined;
    if (row) rowErrors[row.key] = message;
  }

  // ---- The band -------------------------------------------------------------------------------------------------------------
  const cell = (
    name: string,
    options: { readonly required?: boolean; readonly hint?: string } = {},
  ): ReactElement | null => {
    const field: DescribedField | undefined = byName.get(name);
    if (!field) return null;
    const id = fieldId(idPrefix, name);
    return (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={options.required}
        error={problems[name]}
        hint={options.hint}
        htmlFor={id}
      >
        <div className='min-w-0 [&>*]:max-w-full'>
          <DocControl
            docType={QUALITY_KEY}
            field={field}
            id={id}
            label={label(name)}
            value={values[name] ?? ''}
            onChange={(next) => set(name, next)}
            head={values}
            refs={refs}
            invalid={Boolean(problems[name])}
            clearable={!options.required}
            oneLine={name === 'remarks'}
            className='w-full min-w-0'
          />
        </div>
      </DocField>
    );
  };
  const choice = (
    name: 'referenceType' | 'inspectionType',
    options: readonly string[],
    required: boolean,
  ): ReactElement => {
    const id = fieldId(idPrefix, name);
    const items = options.map((value) => ({
      value,
      label: t(`stockQuality.options.${name}.${value}`),
    }));
    return (
      <DocField
        key={name}
        name={name}
        label={label(name)}
        required={required}
        error={problems[name]}
        htmlFor={id}
      >
        <Select
          items={items}
          value={values[name] || null}
          onValueChange={(next) => {
            const now = draftNow();
            commit({
              ...now,
              values: {
                ...now.values,
                [name]: next ? String(next) : '',
                ...(name === 'referenceType'
                  ? { referenceName: '', childRowReference: '' }
                  : {}),
              },
            });
          }}
        >
          <SelectTrigger
            id={id}
            className='w-full min-w-0 pointer-coarse:h-11'
            aria-label={label(name)}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </DocField>
    );
  };
  const voucherCell = (): ReactElement => {
    const id = fieldId(idPrefix, 'referenceName');
    const list = vouchers.data?.data.items ?? [];
    const items = list.map((item) => ({
      value: item.id,
      label: item.number ?? item.id,
    }));
    return (
      <DocField
        key='referenceName'
        name='referenceName'
        label={label('referenceName')}
        required
        error={problems.referenceName}
        htmlFor={id}
      >
        <Select
          items={items}
          value={values.referenceName || null}
          disabled={!voucherType}
          onValueChange={(next) => {
            const now = draftNow();
            commit({
              ...now,
              values: {
                ...now.values,
                referenceName: next ? String(next) : '',
                childRowReference: '',
              },
            });
          }}
        >
          <SelectTrigger
            id={id}
            className='w-full min-w-0 pointer-coarse:h-11'
            aria-label={label('referenceName')}
          >
            <SelectValue placeholder={t('stockQuality.fields.pickVoucher')} />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </DocField>
    );
  };
  const dateCell = (
    <DocField
      key='reportDate'
      name='reportDate'
      label={label('reportDate')}
      error={problems.reportDate}
      htmlFor={fieldId(idPrefix, 'reportDate')}
    >
      <DatePicker
        id={fieldId(idPrefix, 'reportDate')}
        label={label('reportDate')}
        value={values.reportDate ?? ''}
        onChange={(next) => set('reportDate', next)}
        clearable={false}
        className='w-full min-w-0'
      />
    </DocField>
  );

  const top = live ? (
    <div data-slot='stock-quality-fields' className='grid min-w-0 gap-3'>
      <div data-slot='required-row' className={BAND_FRAME}>
        <div className={BAND_ROW}>
          {choice('referenceType', INSPECTED_VOUCHERS, true)}
          {voucherCell()}
          {cell('itemCode', { required: true })}
          {choice('inspectionType', TYPES, true)}
          {dateCell}
        </div>
      </div>
    </div>
  ) : (
    <div data-slot='stock-quality-fields' className='min-w-0'>
      <DocView
        facts
        cancelled={status === 'cancelled' ? cancelledNote : undefined}
        meta={facts ?? []}
      />
    </div>
  );

  // ---- The table ------------------------------------------------------------------------------------------------------------
  const columns: DocLineColumn[] = [
    {
      key: 'name',
      header: t('stockQuality.reading.parameter'),
      role: 'name',
      width: 'minmax(10rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'standard',
      header: t('stockQuality.reading.standard'),
      role: 'text',
      width: 'minmax(7rem,9rem)',
      card: 'full',
    },
    ...Array.from({ length: columnsShown }, (_, index) => ({
      key: `reading${index + 1}`,
      header: t('stockQuality.reading.sample', { count: index + 1 }),
      role: 'quantity' as const,
      width: '6rem',
      card: 'pair' as const,
    })),
    {
      key: 'result',
      header: t('stockQuality.reading.result'),
      role: 'text',
      width: '6.5rem',
      card: 'pair',
    },
  ];
  const cellBox = (key: string, node: ReactNode): ReactNode =>
    key === 'name' ? (
      <div className='min-w-0 pt-1.5 pointer-coarse:pt-3'>{node}</div>
    ) : (
      <div className='flex min-h-8 w-full items-center justify-end in-data-[card-role]:justify-start pointer-coarse:min-h-11'>
        {node}
      </div>
    );
  const renderCell = (
    row: LineDraft & { readonly id: string },
    column: DocLineColumn,
  ): ReactNode => {
    const at = rows.findIndex((item) => item.key === row.key);
    if (column.key === 'name')
      return (
        <span className='flex min-w-0 flex-col break-words'>
          <span>{nameOf(row)}</span>
          {row.values.parameterGroup ? (
            <span className='text-12 text-muted-foreground'>
              {refs?.qualityInspectionParameterGroup?.[row.values.parameterGroup]
                ?.name ?? ''}
            </span>
          ) : null}
        </span>
      );
    if (column.key === 'standard')
      return (
        <span className='block w-full text-left break-words tabular-nums'>
          {standardText(row.values, t)}
        </span>
      );
    if (column.key === 'result') {
      const result = row.values.status ?? '';
      if (live && manualRow(row))
        return (
          <Select
            items={['Accepted', 'Rejected'].map((value) => ({
              value,
              label: t(`stockQuality.options.inspectionStatus.${value}`),
            }))}
            value={result || null}
            onValueChange={(next) =>
              patchRow(row.key, 'status', next ? String(next) : '')
            }
          >
            <SelectTrigger
              className='w-full pointer-coarse:h-11'
              aria-label={t('stockQuality.reading.result')}
            >
              <SelectValue placeholder='-' />
            </SelectTrigger>
            <SelectContent>
              {['Accepted', 'Rejected'].map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`stockQuality.options.inspectionStatus.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      return result ? (
        <ResultText value={result} />
      ) : (
        <span className='text-muted-foreground'>-</span>
      );
    }
    // A word to check (not a number) is typed once, in the first box, and kept in `readingValue` (ERPNext `reading_value`).
    const word = row.values.numeric === 'false';
    if (word && column.key !== 'reading1') return null;
    const name = word ? 'readingValue' : column.key;
    const value = row.values[name] ?? '';
    const bad = outOfRange(row.values, value);
    if (!live)
      return (
        <span
          className={cn('tabular-nums', bad ? 'font-medium text-destructive' : undefined)}
        >
          {value}
        </span>
      );
    return (
      <Input
        id={fieldId(idPrefix, `readings-${at}-${name}`)}
        value={value}
        inputMode={row.values.numeric === 'false' ? 'text' : 'decimal'}
        aria-label={`${nameOf(row)} ${column.header}`}
        aria-invalid={bad || Boolean(problems[`lines.readings.${at}.${name}`])}
        onChange={(event) => patchRow(row.key, name, event.target.value)}
        className={cn(
          'text-right tabular-nums pointer-coarse:h-11',
          bad ? 'border-destructive text-destructive' : undefined,
        )}
      />
    );
  };

  const linesSection = (
    <DocSection
      title={t('stockQuality.lines.title')}
      count={rows.length}
    >
      <div className='grid min-w-0 gap-3'>
        <DocLines<LineDraft & { readonly id: string }>
          mode={live ? 'edit' : 'view'}
          rows={rows.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={(row, column) => cellBox(column.key, renderCell(row, column))}
          cellDeps={[t, live, problems, parameters.rows, columnsShown]}
          rowErrors={rowErrors}
          openControl={openRow}
          rowLabel={(row) => nameOf(row)}
          rowTitle={(row) => nameOf(row)}
        />
        {!rows.length ? (
          <p className='text-13 text-muted-foreground'>
            {t(
              live
                ? 'stockQuality.lines.emptyDraft'
                : 'stockQuality.lines.empty',
            )}
          </p>
        ) : null}
      </div>
    </DocSection>
  );

  // ---- The right column -----------------------------------------------------------------------------------------------------
  const people = (name: 'inspectedBy' | 'verifiedBy'): ReactNode => {
    const id = values[name] ?? '';
    const known = (id ? users?.[id] : undefined) ?? id;
    if (!live)
      return known ? <ReadRow label={label(name)}>{known}</ReadRow> : null;
    return (
      <div className='grid gap-1 py-1'>
        <span className='text-12 text-muted-foreground'>{label(name)}</span>
        <UserPicker
          label={label(name)}
          value={id ? [{ id, name: known }] : []}
          onChange={(list) => set(name, list.at(-1)?.id ?? '')}
          clearLabel={t('stockQuality.fields.clear')}
        />
      </div>
    );
  };
  const resultNode =
    live && values.manualInspection === 'true' ? (
      <Select
        items={['Accepted', 'Rejected'].map((value) => ({
          value,
          label: t(`stockQuality.options.inspectionStatus.${value}`),
        }))}
        value={values.inspectionStatus || null}
        onValueChange={(next) => set('inspectionStatus', next ? String(next) : '')}
      >
        <SelectTrigger
          className='w-full pointer-coarse:h-11'
          aria-label={label('inspectionStatus')}
        >
          <SelectValue placeholder='-' />
        </SelectTrigger>
        <SelectContent>
          {['Accepted', 'Rejected'].map((value) => (
            <SelectItem key={value} value={value}>
              {t(`stockQuality.options.inspectionStatus.${value}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : values.inspectionStatus ? (
      <ResultText value={values.inspectionStatus} />
    ) : null;
  const voucherLink = voucherPath(
    values.referenceType ?? '',
    values.referenceName ?? '',
  );
  const side = (
    <>
      <PropertyGroup title={t('stockQuality.groups.check')}>
        {live ? (
          cell('qualityInspectionTemplate')
        ) : values.qualityInspectionTemplate ? (
          <ReadRow label={label('qualityInspectionTemplate')}>
            {templates.name(values.qualityInspectionTemplate)}
          </ReadRow>
        ) : null}
        {live ? (
          cell('sampleSize')
        ) : (
          <ReadRow label={label('sampleSize')}>{values.sampleSize ?? ''}</ReadRow>
        )}
        {live ? (
          <label className='flex items-center justify-between gap-2 py-1 text-13'>
            {label('manualInspection')}
            <Switch
              checked={values.manualInspection === 'true'}
              onCheckedChange={(on) => set('manualInspection', on ? 'true' : 'false')}
            />
          </label>
        ) : null}
        {resultNode ? (
          <ReadRow label={label('inspectionStatus')}>{resultNode}</ReadRow>
        ) : null}
        {!live && voucherLink ? (
          <ReadRow label={label('referenceName')}>
            <Link to={voucherLink} className='text-primary hover:underline'>
              {values.referenceNumber || values.referenceName}
            </Link>
          </ReadRow>
        ) : null}
      </PropertyGroup>
      <PropertyGroup title={t('stockQuality.groups.people')}>
        {people('inspectedBy')}
        {people('verifiedBy')}
      </PropertyGroup>
    </>
  );

  const barNode = bar ? (
    <DocBar
      shortcuts={!bar.pageSaves}
      summary={t('stockQuality.lines.count', { count: rows.length })}
      edited={bar.edited}
      errors={errors.length}
      onNextError={() => {
        const first = errors[0];
        if (first) focusDocField(first.field, first.reveal);
      }}
      onDiscard={bar.onDiscard}
      busy={bar.busy}
      primary={{
        label: t('stockQuality.save'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  ) : undefined;

  const summary = [
    values.itemName,
    values.referenceNumber,
    values.reportDate,
  ].filter((part): part is string => Boolean(part));

  return (
    <DocumentFrame
      summary={summary}
      strip={live ? <DocErrorStrip errors={errors} /> : null}
      top={top}
      lines={linesSection}
      totals={side}
      totalsWide
      placement='page'
      bar={barNode}
    />
  );
}
