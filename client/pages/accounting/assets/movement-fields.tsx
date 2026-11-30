/* eslint-disable react-refresh/only-export-components -- helpers the tests and the screen config share with the components */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Factory } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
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
import { Input } from '#components/ui/input';

import { CATALOG_ICONS } from '../../catalogs/config.js';
import type { LineDraft } from '../../catalogs/form-model.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { catalogModule } from '../../catalogs/modules.js';
import { useScreenCells } from '../doc-screen/cells.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { AssetPicker, type PickedAsset } from './asset-picker.js';
import { MOVEMENT_KEY, MOVEMENT_LINES, PURPOSE_CELLS } from './model.js';
import { PersonCell } from './people.js';

type Row = LineDraft & { readonly id: string };

const COLUMN_FIELDS = [
  'sourceLocation',
  'targetLocation',
  'fromEmployee',
  'toEmployee',
] as const;
type ColumnField = (typeof COLUMN_FIELDS)[number];

// The options endpoint names people of a head field only (a line's `ref: user` cell is not served: FIELD_NOT_ALLOWED), so the giver and the
// receiver pick from the same people as a card's custodian.
const PEOPLE_SOURCE = (_field: 'fromEmployee' | 'toEmployee'): string =>
  'documents/asset/options/custodian';

/** The company's own clock, "YYYY-MM-DDTHH:mm" (the day is the company's day, not UTC's, from 00:00 to 07:00 in Hà Nội). */
export function companyNow(now = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** The two cells of a time: the day and the hour (the movement, and the failure and completion of a repair). */
export function DateTimeCell({
  id,
  label,
  value,
  onChange,
  invalid,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly invalid?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const day = value.slice(0, 10);
  const hour = value.slice(11, 16);
  if (!onChange)
    return (
      <p id={id} className='min-h-8 text-sm leading-8 tabular-nums'>
        {value
          ? new Intl.DateTimeFormat('vi-VN', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
            }).format(new Date(`${day}T00:00`)) + (hour ? ` ${hour}` : '')
          : ''}
      </p>
    );
  return (
    <div className='flex min-w-0 gap-2'>
      <div className='min-w-0 flex-1'>
        <DatePicker
          id={id}
          label={label}
          placeholder={t('datePicker.placeholder')}
          value={day}
          clearable={false}
          onChange={(next) =>
            onChange(next ? `${next}T${hour || '00:00'}` : '')
          }
          className={
            invalid ? 'rounded-lg border border-destructive' : undefined
          }
        />
      </div>
      <Input
        type='time'
        aria-label={t('accounting.assetMovementScreen.time')}
        value={hour}
        disabled={!day}
        className='w-36 shrink-0 pointer-coarse:min-h-11'
        onChange={(event) =>
          onChange(`${day}T${event.target.value || '00:00'}`)
        }
      />
    </div>
  );
}

/** Which of the four place and person cells the purpose asks for (asset_movement.js `set_required_fields`), the others are left out. */
export function shownColumns(purpose: string): readonly ColumnField[] {
  const cells = PURPOSE_CELLS[purpose];
  if (!cells) return [];
  return COLUMN_FIELDS.filter(
    (name) => cells[name].editable || cells[name].required,
  );
}

/**
 * The form of an asset movement in the order of asset_movement.json: the purpose and the time, then the assets: each row names a card
 * (its place and person fill the "from" cells, asset_movement.js `asset`) and the place and person it goes to. The cells a row shows
 * follow the purpose. An approved movement moves the cards (their place and person); cancelling it moves them back to the last
 * approved movement.
 */
export function MovementFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const {
    description,
    draft,
    onChange,
    problems,
    idPrefix,
    bar,
    refs,
    people,
  } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: MOVEMENT_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const purpose = values.purpose ?? '';
  const lineRows = draft.lines[MOVEMENT_LINES];
  const rows = useMemo(() => lineRows ?? [], [lineRows]);
  // What the picked cards told about their place and person (the page has not read them yet).
  const [seen, setSeen] = useState<{
    readonly labels: Readonly<Record<string, string>>;
    readonly users: Readonly<Record<string, string>>;
    readonly places: Readonly<Record<string, string>>;
  }>({ labels: {}, users: {}, places: {} });
  const api = useApiClient();
  const shown = shownColumns(purpose);
  const names = { ...people, ...seen.users };
  const placeName = (id: string): string =>
    seen.places[id] ?? refs?.location?.[id]?.name ?? '';

  // A form opened from a card comes with the card's place as an id only: its name is asked once, as the options of the cell resolve ids.
  const unnamed = [
    ...new Set(
      rows
        .flatMap((row) => [
          row.values.sourceLocation,
          row.values.targetLocation,
        ])
        .filter(
          (id): id is string =>
            Boolean(id) && !seen.places[id] && !refs?.location?.[id],
        ),
    ),
  ].join(',');
  useEffect(() => {
    if (!unnamed) return;
    let live = true;
    void api
      .request<{ data: { id: string; name: string }[] }>({
        path: `documents/${MOVEMENT_KEY}/options/${MOVEMENT_LINES}.sourceLocation`,
        query: { ids: unnamed },
      })
      .then(
        ({ data }) => {
          if (live)
            setSeen((held) => ({
              ...held,
              places: {
                ...held.places,
                ...Object.fromEntries(
                  data.map((found) => [found.id, found.name]),
                ),
              },
            }));
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [api, unnamed]);

  const errors: DocError[] = Object.entries(problems).map(
    ([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : t('accounting.assetMovement.lines.assets')}: ${message}`,
    }),
  );

  const setRows = (next: readonly LineDraft[]): void =>
    onChange?.({ ...draft, lines: { ...draft.lines, [MOVEMENT_LINES]: next } });
  const update = (
    row: LineDraft,
    patch: Readonly<Record<string, string>>,
  ): void =>
    setRows(
      rows.map((item) =>
        item.key === row.key
          ? { ...item, values: { ...item.values, ...patch } }
          : item,
      ),
    );

  const pick = (row: LineDraft, asset: PickedAsset | undefined): void => {
    if (!asset) return;
    setSeen((held) => ({
      labels: {
        ...held.labels,
        [asset.id]: `${asset.number} ${asset.assetName}`.trim(),
      },
      users: { ...held.users, ...asset.names.users },
      places: { ...held.places, ...asset.names.location },
    }));
    // asset_movement.js `asset`: the place and the person the card holds now are the row's source and giver.
    update(row, {
      asset: asset.id,
      assetName: asset.assetName,
      sourceLocation: asset.location,
      fromEmployee: asset.custodian,
    });
  };

  const rowErrors = useMemo(() => {
    const found: Record<string, string> = {};
    rows.forEach((row, index) => {
      const prefix = `lines.${MOVEMENT_LINES}.${index}.`;
      const first = Object.entries(problems).find(([path]) =>
        path.startsWith(prefix),
      );
      if (first) found[row.key] = first[1];
    });
    return found;
  }, [rows, problems]);

  const columns = useMemo<readonly DocLineColumn[]>(
    () => [
      {
        key: 'asset',
        header: t('accounting.assetMovement.fields.asset'),
        role: 'name',
        width: 'minmax(10rem,1.3fr)',
      },
      ...shown.map((name): DocLineColumn => ({
        key: name,
        header: t(`accounting.assetMovement.fields.${name}`),
        role: 'text',
        width: 'minmax(8rem,1fr)',
      })),
    ],
    [shown, t],
  );

  const cell = (
    row: Row,
    column: DocLineColumn,
    index: number,
  ): ReactElement | null => {
    const value = row.values[column.key] ?? '';
    const invalid = Boolean(
      problems[`lines.${MOVEMENT_LINES}.${index}.${column.key}`],
    );
    const id = `${idPrefix}-${MOVEMENT_LINES}-${index}-${column.key}`;
    if (column.key === 'asset')
      return editing ? (
        <AssetPicker
          id={id}
          label={column.header}
          value={value}
          valueLabel={seen.labels[value] ?? row.values.assetName ?? ''}
          invalid={invalid}
          exclude={rows
            .filter((item) => item.key !== row.key)
            .map((item) => item.values.asset ?? '')}
          onPick={(asset) => pick(row, asset)}
        />
      ) : value ? (
        <RecordLink to={`/accounting/assets/${encodeURIComponent(value)}`}>
          <span className='inline-flex min-w-0 items-center gap-1.5 break-words'>
            <Factory
              aria-hidden
              className='size-4 shrink-0 text-muted-foreground'
            />
            {row.values.assetName || t('accounting.asset.title')}
          </span>
        </RecordLink>
      ) : null;
    const field = column.key as ColumnField;
    const rule = PURPOSE_CELLS[purpose]?.[field];
    const locked = !rule?.editable;
    if (field === 'sourceLocation' || field === 'targetLocation')
      return editing && !locked ? (
        <LinkPicker
          target='location'
          id={id}
          label={column.header}
          noun={t('catalogs.types.location').toLocaleLowerCase()}
          source={`documents/${MOVEMENT_KEY}/options/${MOVEMENT_LINES}.${field}`}
          noCreate
          bare
          value={value || null}
          selected={value ? refs?.location?.[value] : undefined}
          onChange={(next) => update(row, { [field]: next ?? '' })}
          icon={CATALOG_ICONS.location}
          tone={catalogModule('accounting').tone}
          clearable={!rule?.required}
          invalid={invalid}
        />
      ) : value ? (
        <span className='break-words'>{placeName(value) || ' '}</span>
      ) : null;
    return value || (editing && !locked) ? (
      <PersonCell
        id={id}
        label={column.header}
        value={value}
        names={names}
        source={PEOPLE_SOURCE(field)}
        disabled={locked}
        invalid={invalid}
        onChange={
          editing && !locked
            ? (next) => update(row, { [field]: next })
            : undefined
        }
      />
    ) : null;
  };

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          <DocGrid>
            {cells.head('purpose', { span: 2, required: true })}
            <DocField
              name='transactionDate'
              label={cells.label('transactionDate')}
              required={editing}
              view={!editing}
              htmlFor={`${idPrefix}-transactionDate`}
              span={2}
              error={problems.transactionDate}
            >
              <DateTimeCell
                id={`${idPrefix}-transactionDate`}
                label={cells.label('transactionDate')}
                value={values.transactionDate ?? ''}
                invalid={Boolean(problems.transactionDate)}
                onChange={
                  editing
                    ? (next) => cells.set('transactionDate', next)
                    : undefined
                }
              />
            </DocField>
          </DocGrid>
          <DocSection
            title={t('accounting.assetMovement.lines.assets')}
            count={rows.length}
          >
            {purpose || !editing ? (
              <DocLines<Row>
                mode={editing ? 'edit' : 'view'}
                rows={rows.map((row) => ({ ...row, id: row.key }))}
                columns={columns}
                addLabel={t('accounting.assetMovementScreen.addAsset')}
                onAdd={
                  editing
                    ? () =>
                        setRows([
                          ...rows,
                          {
                            key: `new-${Date.now()}-${rows.length}`,
                            values: {},
                          },
                        ])
                    : undefined
                }
                onRemove={
                  editing
                    ? (row) =>
                        setRows(rows.filter((item) => item.key !== row.id))
                    : undefined
                }
                rowErrors={rowErrors}
                rowLabel={(_row, index) =>
                  t('accounting.assetMovementScreen.row', { index: index + 1 })
                }
                renderCell={(row, column, index) => cell(row, column, index)}
              />
            ) : (
              <p className='text-sm text-muted-foreground'>
                {t('accounting.assetMovementScreen.pickPurposeFirst')}
              </p>
            )}
          </DocSection>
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
              label: t('accounting.assetMovementScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.assetMovementScreen.saveApprove'),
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
