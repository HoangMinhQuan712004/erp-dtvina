import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocGrid,
  DocLines,
  DocSection,
  DocumentFrame,
  focusDocField,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { dayText } from '#lib/day-text';

import { CATALOG_ICONS } from '../../catalogs/config.js';
import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { catalogModule } from '../../catalogs/modules.js';
import { useScreenCells } from '../doc-screen/cells.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { useRecordTexts } from '../deferred/use-record-texts.js';
import { AssetPicker, type PickedAsset } from './asset-picker.js';
import { SHIFT_KEY, SHIFT_LINES } from './model.js';

type Row = LineDraft & { readonly id: string };

/**
 * Phân bổ ca (Asset Shift Allocation, asset_shift_allocation.js): the card and its book are picked, the first save fills the schedule
 * of that book, and then the shift of each period is chosen (the date and the amounts are read only: `make_schedules_editable`).
 * ERPNext shows the table only once the document is saved (`depends_on: eval:!doc.__islocal`). A period that already has an entry
 * keeps its shift (the server says so), so its shift reads as text. The "previous schedule" id the document keeps is not shown.
 */
export function ShiftFields(props: ScreenFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    refs,
    recordId,
  } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: SHIFT_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const lineRows = draft.lines[SHIFT_LINES];
  const rows = useMemo(() => lineRows ?? [], [lineRows]);
  const [labels, setLabels] = useState<Readonly<Record<string, string>>>({});
  const saved = Boolean(recordId);
  const asset = values.asset ?? '';

  const wanted = useMemo(
    () => [
      ...(asset ? [{ type: 'asset', id: asset }] : []),
      ...rows.flatMap((row) =>
        row.values.shift
          ? [{ type: 'assetShiftFactor', id: row.values.shift }]
          : [],
      ),
    ],
    [asset, rows],
  );
  const texts = useRecordTexts(wanted);
  const nameOf = (type: string, id: string): string =>
    texts.get(`${type}:${id}`) ?? '';

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
    }),
  );

  const setRows = (next: readonly LineDraft[]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, [SHIFT_LINES]: next } });
  const setShift = (row: LineDraft, shift: string): void =>
    setRows(
      rows.map((item) =>
        item.key === row.key
          ? { ...item, values: { ...item.values, shift } }
          : item,
      ),
    );
  const rowErrors = useMemo(() => {
    const found: Record<string, string> = {};
    rows.forEach((row, index) => {
      const first = Object.entries(problems).find(([path]) =>
        path.startsWith(`lines.${SHIFT_LINES}.${index}.`),
      );
      if (first) found[row.key] = first[1];
    });
    return found;
  }, [rows, problems]);

  const columns: readonly DocLineColumn[] = [
    {
      key: 'scheduleDate',
      header: t('accounting.assetShiftAllocation.fields.scheduleDate'),
      role: 'text',
      width: 'minmax(7rem,0.8fr)',
    },
    {
      key: 'depreciationAmount',
      header: t('accounting.assetShiftAllocation.fields.depreciationAmount'),
      role: 'amount',
      width: 'minmax(7rem,1fr)',
    },
    {
      key: 'accumulatedDepreciationAmount',
      header: t(
        'accounting.assetShiftAllocation.fields.accumulatedDepreciationAmount',
      ),
      role: 'amount',
      width: 'minmax(7rem,1fr)',
    },
    {
      key: 'shift',
      header: t('accounting.assetShiftAllocation.fields.shift'),
      role: 'text',
      width: 'minmax(9rem,1fr)',
    },
  ];

  const cell = (
    row: Row,
    column: DocLineColumn,
    index: number,
  ): ReactElement | null => {
    const value = row.values[column.key] ?? '';
    if (column.key === 'scheduleDate')
      return <span className='tabular-nums'>{dayText(value)}</span>;
    if (
      column.key === 'depreciationAmount' ||
      column.key === 'accumulatedDepreciationAmount'
    )
      return (
        <span className='tabular-nums whitespace-nowrap'>
          {formatAmount(value, i18n.language)}
        </span>
      );
    // The shift: a period that has its entry keeps it (the server refuses a change), so it reads as text.
    const booked = Boolean(row.values.journalEntry);
    if (editing && !booked)
      return (
        <LinkPicker
          target='assetShiftFactor'
          id={`${idPrefix}-${SHIFT_LINES}-${index}-shift`}
          label={column.header}
          noun={t('catalogs.types.assetShiftFactor').toLocaleLowerCase()}
          source={`documents/${SHIFT_KEY}/options/${SHIFT_LINES}.shift`}
          noCreate
          bare
          value={value || null}
          selected={value ? refs?.assetShiftFactor?.[value] : undefined}
          onChange={(next) => setShift(row, next ?? '')}
          icon={CATALOG_ICONS.assetShiftFactor}
          tone={catalogModule('accounting').tone}
          clearable={false}
          invalid={Boolean(problems[`lines.${SHIFT_LINES}.${index}.shift`])}
        />
      );
    const name =
      nameOf('assetShiftFactor', value) ||
      refs?.assetShiftFactor?.[value]?.name;
    return value ? (
      <span className='inline-flex flex-wrap items-center gap-2'>
        <span>{name ?? ''}</span>
        {booked ? (
          <StatusBadge tone='success' size='sm'>
            {t('accounting.assetSchedule.state.booked')}
          </StatusBadge>
        ) : null}
      </span>
    ) : null;
  };

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          <DocGrid>
            <DocField
              name='asset'
              label={cells.label('asset')}
              required={editing}
              view={!editing}
              htmlFor={`${idPrefix}-asset`}
              span={2}
              error={problems.asset}
            >
              {editing && !saved ? (
                <AssetPicker
                  id={`${idPrefix}-asset`}
                  label={cells.label('asset')}
                  value={asset}
                  valueLabel={labels[asset] ?? nameOf('asset', asset)}
                  invalid={Boolean(problems.asset)}
                  onPick={(picked: PickedAsset | undefined) => {
                    if (!picked) return;
                    setLabels((held) => ({
                      ...held,
                      [picked.id]:
                        `${picked.number} ${picked.assetName}`.trim(),
                    }));
                    cells.set('asset', picked.id);
                  }}
                />
              ) : asset ? (
                <RecordLink
                  to={`/accounting/assets/${encodeURIComponent(asset)}`}
                >
                  <span className='inline-flex min-w-0 items-center gap-1.5 break-words'>
                    <Factory
                      aria-hidden
                      className='size-4 shrink-0 text-muted-foreground'
                    />
                    {nameOf('asset', asset) ||
                      labels[asset] ||
                      t('accounting.asset.title')}
                  </span>
                </RecordLink>
              ) : null}
            </DocField>
            {cells.head('financeBook', { span: 2, readOnly: saved })}
          </DocGrid>
          {saved ? (
            <DocSection
              title={t(
                'accounting.assetShiftAllocation.lines.depreciationSchedule',
              )}
              count={rows.length}
            >
              <DocLines<Row>
                mode={editing ? 'edit' : 'view'}
                rows={rows.map((row) => ({ ...row, id: row.key }))}
                columns={columns}
                rowErrors={rowErrors}
                renderCell={cell}
                rowLabel={(row, index) =>
                  `${index + 1}. ${dayText(row.values.scheduleDate ?? '')}`
                }
              />
            </DocSection>
          ) : editing ? (
            <p
              className='text-sm text-muted-foreground'
              data-slot='shift-first-save'
            >
              {t('accounting.assetShiftScreen.firstSave')}
            </p>
          ) : null}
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
              label: t('accounting.assetShiftScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove && saved
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.assetShiftScreen.saveApprove'),
                      shortcut: 'Ctrl Shift S',
                      onSelect: bar.onSaveApprove,
                    },
                  ]
                : []
            }
          />
        ) : undefined
      }
    />
  );
}
