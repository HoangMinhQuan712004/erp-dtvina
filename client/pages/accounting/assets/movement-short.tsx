/**
 * "Điều chuyển tài sản" of the short edition (mb-moi-dieu-chuyen; de-bai-tai-san.md 2): no purpose is asked. The left column
 * holds what most machines get (new place, new holder, when); a row's cell may say otherwise.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight, ListChecks, RotateCcw } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';

import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocDialog,
  DocErrorStrip,
  DocLines,
  focusDocField,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import {
  ShortChoices,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortNotices,
  ShortTable,
  ShortToolbar,
  ShortTotals,
} from '#components/short-form';
import { TimeInput } from '#components/time-input';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';

import { CATALOG_ICONS } from '../../catalogs/config.js';
import type { LineDraft } from '../../catalogs/form-model.js';
import { LinkPicker } from '../../catalogs/link-picker.js';
import { catalogModule } from '../../catalogs/modules.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { AssetPicker, type PickedAsset } from './asset-picker.js';
import { MOVEMENT_KEY, MOVEMENT_LINES } from './model.js';
import { askedOf, derived, moveOf, NOBODY } from './movement-model.js';
import { PersonCell } from './people.js';

type Row = LineDraft & { readonly id: string };

const PEOPLE_SOURCE = 'documents/asset/options/custodian';
const PLACE_SOURCE = `documents/${MOVEMENT_KEY}/options/${MOVEMENT_LINES}.targetLocation`;

/** The value most rows hold ('' where they keep what the card has). */
function common(rows: readonly LineDraft[], name: '_loc' | '_holder'): string {
  const counts = new Map<string, number>();
  for (const row of rows)
    counts.set(
      row.values[name] ?? '',
      (counts.get(row.values[name] ?? '') ?? 0) + 1,
    );
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

export function ShortMovementFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const { draft, onChange, problems, idPrefix, bar, refs, people } = props;
  const values = draft.values;
  const rows = (draft.lines[MOVEMENT_LINES] ?? []).map((row) =>
    askedOf(row, values.purpose ?? ''),
  );
  const assets = rows.filter((row) => row.values.asset);
  const [place, setPlace] = useState(() => common(assets, '_loc'));
  const [holder, setHolder] = useState(() => common(assets, '_holder'));
  const [holderKind, setHolderKind] = useState(() => {
    const found = common(assets, '_holder');
    return found === NOBODY ? 'nobody' : found ? 'person' : 'keep';
  });
  const [picking, setPicking] = useState(false);
  const [seen, setSeen] = useState<{
    readonly users: Readonly<Record<string, string>>;
    readonly places: Readonly<Record<string, string>>;
  }>({ users: {}, places: {} });
  const names = { ...people, ...seen.users };
  const placeName = (id: string): string =>
    seen.places[id] ?? refs?.location?.[id]?.name ?? '';
  const personName = (id: string): string => names[id] ?? '';

  // A form opened from a card comes with ids only: the places are named once.
  const unnamed = [
    ...new Set(
      rows
        .flatMap((row) => [row.values.sourceLocation, row.values._loc])
        .filter((id): id is string => Boolean(id) && !placeName(id)),
    ),
  ].join(',');
  useEffect(() => {
    if (!unnamed) return;
    let live = true;
    void api
      .request<{ data: { id: string; name: string }[] }>({
        path: PLACE_SOURCE,
        query: { ids: unnamed },
      })
      .then(({ data }) => {
        if (live)
          setSeen((held) => ({
            ...held,
            places: {
              ...held.places,
              ...Object.fromEntries(data.map((one) => [one.id, one.name])),
            },
          }));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, unnamed]);
  const holders = [
    ...new Set(
      rows
        .flatMap((row) => [row.values.fromEmployee, row.values._holder])
        .filter(
          (id): id is string =>
            Boolean(id) && id !== NOBODY && !names[id],
        ),
    ),
  ].join(',');
  useEffect(() => {
    if (!holders) return;
    let live = true;
    void api
      .request<{ data: { id: string; name: string }[] }>({
        path: PEOPLE_SOURCE,
        query: { ids: holders },
      })
      .then(({ data }) => {
        if (live)
          setSeen((held) => ({
            ...held,
            users: {
              ...held.users,
              ...Object.fromEntries(data.map((one) => [one.id, one.name])),
            },
          }));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, holders]);

  const commit = (
    next: readonly LineDraft[],
    more: Readonly<Record<string, string>> = {},
  ): void =>
    onChange?.(
      derived({
        values: { ...values, ...more },
        lines: { ...draft.lines, [MOVEMENT_LINES]: next },
      }),
    );
  const patch = (key: string, more: Readonly<Record<string, string>>): void =>
    commit(
      rows.map((row) =>
        row.key === key ? { ...row, values: { ...row.values, ...more } } : row,
      ),
    );
  const applyAll = (name: '_loc' | '_holder', value: string): void =>
    commit(rows.map((row) => ({ ...row, values: { ...row.values, [name]: value } })));

  const addAssets = (found: readonly PickedAsset[]): void => {
    if (!found.length) return;
    const held = new Set(rows.map((row) => row.values.asset));
    setSeen((before) => ({
      users: found.reduce((all, one) => ({ ...all, ...one.names.users }), before.users),
      places: found.reduce((all, one) => ({ ...all, ...one.names.location }), before.places),
    }));
    commit([
      ...rows.filter((row) => row.values.asset),
      ...found
        .filter((one) => !held.has(one.id))
        .map((one, index) => ({
          key: `new-${Date.now()}-${index}`,
          values: {
            asset: one.id,
            assetName: one.assetName,
            sourceLocation: one.location,
            fromEmployee: one.custodian,
            _serial: one.serialNumber,
            _number: one.number,
            _loc: place,
            _holder: holder,
          },
        })),
    ]);
  };

  // ---- What is wrong ------------------------------------------------------------------------------------------------------------
  const unchanged = assets.filter((row) => {
    const move = moveOf(row);
    return !move.placeChanged && !move.holderChanged;
  });
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => ({
    field: path,
    label: message,
  }));
  const rowErrors: Record<string, string> = {};
  rows.forEach((row, index) => {
    const prefix = `lines.${MOVEMENT_LINES}.${index}.`;
    const found = Object.entries(problems).find(([path]) =>
      path.startsWith(prefix),
    );
    if (found) rowErrors[row.key] = found[1];
    else if (unchanged.some((one) => one.key === row.key))
      rowErrors[row.key] = t('stockShort.move.noChange');
  });
  const ready = assets.length > 0 && !unchanged.length;

  // ---- Cells --------------------------------------------------------------------------------------------------------------------
  const revert = (label: string, onClick: () => void): ReactElement => (
    <button
      type='button'
      aria-label={label}
      title={label}
      className='grid size-8 shrink-0 place-content-center rounded-md text-muted-foreground hover:bg-muted pointer-coarse:size-11'
      onClick={onClick}
    >
      <RotateCcw className='size-4' aria-hidden />
    </button>
  );
  const changed = (before: string, control: ReactNode): ReactElement => (
    <div className='flex w-full min-w-0 items-center gap-1.5'>
      {before ? (
        <>
          <span className='shrink-0 truncate text-muted-foreground'>
            {before}
          </span>
          <ArrowRight
            aria-hidden
            className='size-4 shrink-0 text-muted-foreground'
          />
        </>
      ) : null}
      {control}
    </div>
  );
  const renderCell = (
    row: Row,
    column: DocLineColumn,
    _index?: number,
    context?: string,
  ): ReactNode => {
    const id = `${idPrefix}-${row.key}-${column.key}`;
    const move = moveOf(row);
    if (column.key === 'asset') {
      if (!row.values.asset)
        return null;
      return (
        <span className='flex min-w-0 flex-col'>
          <b className='break-words'>{row.values.assetName}</b>
          {row.values._serial || row.values._number ? (
            <span className='text-12 text-muted-foreground'>
              {row.values._serial || row.values._number}
            </span>
          ) : null}
          {/* A phone's card folds the two cells away: it still says from where to where. */}
          {context === 'card' && placeName(move.from) ? (
            <span className='text-13 font-normal break-words text-muted-foreground'>
              {move.placeChanged
                ? `${placeName(move.from)} → ${placeName(row.values._loc ?? '')}`
                : t('stockShort.move.kept', { name: placeName(move.from) })}
            </span>
          ) : null}
        </span>
      );
    }
    if (column.key === 'place') {
      const before = placeName(move.from);
      const picker = (
        <LinkPicker
          target='location'
          id={id}
          label={column.header}
          noun={t('catalogs.types.location').toLocaleLowerCase()}
          source={PLACE_SOURCE}
          noCreate
          bare
          clearable={false}
          value={row.values._loc || null}
          selected={
            row.values._loc
              ? { code: '', name: placeName(row.values._loc), active: true }
              : undefined
          }
          placeholder={
            row.values._loc
              ? undefined
              : t('stockShort.move.kept', { name: before })
          }
          onChange={(next) =>
            patch(row.key, { _loc: next === move.from ? '' : (next ?? '') })
          }
          icon={CATALOG_ICONS.location}
          tone={catalogModule('accounting').tone}
          className='min-w-0 flex-1'
        />
      );
      return move.placeChanged ? (
        <div className='flex w-full min-w-0 items-center'>
          {changed(before, picker)}
          {revert(t('stockShort.move.revert'), () =>
            patch(row.key, { _loc: '' }),
          )}
        </div>
      ) : (
        picker
      );
    }
    if (column.key === 'holder') {
      const before = personName(move.fromHolder);
      const picker = (
        <PersonCell
          id={id}
          label={column.header}
          value={row.values._holder === NOBODY ? '' : (row.values._holder ?? '')}
          names={names}
          source={PEOPLE_SOURCE}
          placeholder={
            row.values._holder === NOBODY
              ? t('stockShort.move.nobody')
              : // A holder whose name is still on its way is not "nobody".
                move.fromHolder && !before
                ? ''
                : t('stockShort.move.kept', {
                    name: before || t('stockShort.move.nobody'),
                  })
          }
          onChange={(next) =>
            patch(row.key, {
              _holder: next === move.fromHolder ? '' : next,
            })
          }
        />
      );
      return move.holderChanged ? (
        <div className='flex w-full min-w-0 items-center'>
          {changed(before, picker)}
          {revert(t('stockShort.move.revert'), () =>
            patch(row.key, { _holder: '' }),
          )}
        </div>
      ) : (
        picker
      );
    }
    return null;
  };

  const columns: DocLineColumn[] = [
    {
      key: 'asset',
      header: t('accounting.assetMovement.fields.asset'),
      role: 'name',
    },
    {
      key: 'place',
      header: t('stockShort.move.place'),
      role: 'text',
      width: '320px',
    },
    {
      key: 'holder',
      header: t('stockShort.move.holder'),
      role: 'text',
      width: '220px',
    },
  ];

  const moment = values.transactionDate ?? '';
  const day = moment.slice(0, 10);
  const hour = moment.slice(11, 16);
  const places = assets.filter((row) => moveOf(row).placeChanged).length;
  const handed = assets.filter((row) => moveOf(row).holderChanged).length;

  const left = (
    <>
      <ShortFacts>
        <ShortFact
          name='newPlace'
          label={t('stockShort.move.newPlace')}
          htmlFor={`${idPrefix}-newPlace`}
        >
          <div className='flex min-w-0 items-center'>
            <LinkPicker
              target='location'
              id={`${idPrefix}-newPlace`}
              label={t('stockShort.move.newPlace')}
              noun={t('catalogs.types.location').toLocaleLowerCase()}
              source={PLACE_SOURCE}
              noCreate
              bare
              value={place || null}
              selected={
                place
                  ? { code: '', name: placeName(place), active: true }
                  : undefined
              }
              placeholder={t('stockShort.move.keep')}
              onChange={(next, option) => {
                if (next && option)
                  setSeen((held) => ({
                    ...held,
                    places: { ...held.places, [next]: option.name },
                  }));
                setPlace(next ?? '');
                applyAll('_loc', next ?? '');
              }}
              icon={CATALOG_ICONS.location}
              tone={catalogModule('accounting').tone}
              clearable
              className='w-full min-w-0'
            />
          </div>
        </ShortFact>
        <ShortFact
          name='transactionDate'
          label={t('stockShort.move.date')}
          required
          htmlFor={`${idPrefix}-transactionDate`}
          error={problems.transactionDate}
        >
          <DatePicker
            id={`${idPrefix}-transactionDate`}
            label={t('stockShort.move.date')}
            value={day}
            clearable={false}
            onChange={(next) =>
              commit(rows, {
                transactionDate: next ? `${next}T${hour || '00:00'}` : '',
              })
            }
            className='w-full min-w-0'
          />
        </ShortFact>
        <ShortFact
          name='time'
          label={t('accounting.assetMovementScreen.time')}
          htmlFor={`${idPrefix}-time`}
        >
          <TimeInput
            id={`${idPrefix}-time`}
            label={t('accounting.assetMovementScreen.time')}
            value={hour}
            className='w-full'
            onChange={(next) =>
              commit(rows, { transactionDate: `${day}T${next}` })
            }
          />
        </ShortFact>
      </ShortFacts>
      <section data-short-party>
          <ShortChoices
            label={t('stockShort.move.newHolder')}
            stacked
            value={holderKind}
            options={[
              { value: 'keep', label: t('stockShort.move.keep') },
              { value: 'person', label: t('stockShort.move.person') },
              { value: 'nobody', label: t('stockShort.move.nobody') },
            ]}
            onChange={(next) => {
              setHolderKind(next);
              const value = next === 'nobody' ? NOBODY : '';
              setHolder(value);
              applyAll('_holder', value);
            }}
          />
          {holderKind === 'person' ? (
            <PersonCell
              id={`${idPrefix}-newHolder`}
              label={t('stockShort.move.newHolder')}
              value={holder === NOBODY ? '' : holder}
              names={names}
              source={PEOPLE_SOURCE}
              onChange={(next) => {
                setHolder(next);
                applyAll('_holder', next);
              }}
            />
          ) : null}
      </section>
    </>
  );

  const summary = [
    places ? t('stockShort.move.placeCount', { count: places }) : '',
    handed ? t('stockShort.move.holderCount', { count: handed }) : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <ShortForm
      className='short-asset-movement'
      strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
      left={left}
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field, first.reveal);
            }}
            onDiscard={bar.onDiscard}
            discardOnPhone
            send={bar.send && ready ? bar.send : undefined}
            sendInline
            busy={bar.busy}
            primary={{
              label: t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : null
      }
    >
      <ShortToolbar
        title={t('stockShort.move.lines')}
        count={t('stockShort.move.count', { count: assets.length })}
      >
        <div className='min-w-0 flex-1 basis-64 max-sm:[&_button]:h-11 max-sm:[&_button]:rounded-lg max-sm:[&_button]:border max-sm:[&_button]:border-input! max-sm:[&_button]:bg-card! max-sm:[&_button]:px-3!'>
          <AssetPicker
            id={`${idPrefix}-find`}
            label={t('stockShort.move.find')}
            value=''
            valueLabel=''
            placeholder={t('stockShort.move.find')}
            exclude={assets.map((row) => row.values.asset ?? '')}
            onPick={(asset) => asset && addAssets([asset])}
          />
        </div>
        <Button
          type='button'
          variant='secondary'
          className='pointer-coarse:h-11'
          onClick={() => setPicking(true)}
        >
          <ListChecks data-icon='inline-start' />
          {t('stockShort.move.many')}
        </Button>
      </ShortToolbar>
      <ShortNotices
        items={[
          unchanged.length > 0 && {
            key: 'unchanged',
            tone: 'warn',
            title: t('stockShort.move.unchanged', { count: unchanged.length }),
          },
        ]}
      />
      <div data-slot='asset-movement-lines' className='contents'>
        <ShortTable>
          <DocLines<Row>
            mode='edit'
            short
            tableId='asset.movementLines'
            rows={assets.map((row) => ({ ...row, id: row.key }))}
            columns={columns}
            renderCell={renderCell}
            cellDeps={[t, refs, seen, problems, rows]}
            onRemove={(row) => commit(rows.filter((one) => one.key !== row.id))}
            rowErrors={rowErrors}
            rowLabel={(_row, index) =>
              t('accounting.assetMovementScreen.row', { index: index + 1 })
            }
            rowTitle={(row) => row.values.assetName ?? ''}
          />
        </ShortTable>
      </div>
      <ShortTotals
        total={{
          key: 'total',
          label: t('stockShort.move.summary'),
          value: summary || t('stockShort.move.nothing'),
        }}
      />
      {picking ? (
        <PickAssets
          held={assets.map((row) => row.values.asset ?? '')}
          onClose={() => setPicking(false)}
          onAdd={(found) => {
            addAssets(found);
            setPicking(false);
          }}
        />
      ) : null}
    </ShortForm>
  );
}

const MOVABLE = [
  { field: 'status', op: 'eq', value: 'approved' },
  {
    field: 'assetStatus',
    op: 'in',
    value: [
      'submitted',
      'partiallyDepreciated',
      'fullyDepreciated',
      'inMaintenance',
    ],
  },
];
const PAGE = 20;

/** "Chọn nhiều tài sản": the approved cards that may move, searched on the server, the choice kept across searches. */
function PickAssets({
  held,
  onClose,
  onAdd,
}: {
  readonly held: readonly string[];
  readonly onClose: () => void;
  readonly onAdd: (assets: readonly PickedAsset[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [chosen, setChosen] = useState<ReadonlyMap<string, PickedAsset>>(
    new Map(),
  );
  const query = new URLSearchParams({
    filter: JSON.stringify(MOVABLE),
    limit: String(limit),
    sort: 'number',
    ...(search.trim() ? { q: search.trim() } : {}),
  });
  const list = useListData<{
    data: {
      items: readonly Record<string, unknown>[];
      refs?: {
        users?: Record<string, string>;
        catalogs?: { location?: Record<string, { name: string }> };
      };
    };
  }>(`documents/asset/records?${query}`);
  const text = (value: unknown): string =>
    typeof value === 'string' ? value : '';
  const refs = list.data?.data.refs;
  const found = (list.data?.data.items ?? []).map((row): PickedAsset => ({
    id: text(row.id),
    number: text(row.number),
    assetName: text(row.assetName),
    location: text(row.location),
    custodian: text(row.custodian),
    serialNumber: text(row.serialNumber),
    totalAssetCost: '',
    valueAfterDepreciation: '',
    assetQuantity: '',
    names: {
      users: refs?.users ?? {},
      location: Object.fromEntries(
        Object.entries(refs?.catalogs?.location ?? {}).map(([key, one]) => [
          key,
          one.name,
        ]),
      ),
    },
  }));
  return (
    <DocDialog
      open
      size='lg'
      onClose={onClose}
      title={t('stockShort.move.many')}
      primary={{
        label: t('stockShort.move.add', { count: chosen.size }),
        disabled: !chosen.size,
        onSelect: () => onAdd([...chosen.values()]),
      }}
    >
      <Input
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setLimit(PAGE);
        }}
        placeholder={t('stockShort.move.find')}
        aria-label={t('stockShort.move.find')}
        className='pointer-coarse:h-11'
      />
      <ul className='mt-3 max-h-[45vh] divide-y overflow-auto rounded-lg border'>
        {found.map((one) => {
          const on = chosen.has(one.id) || held.includes(one.id);
          return (
            <li key={one.id}>
              <label className='flex min-h-11 items-center gap-3 px-3 py-1.5'>
                <Checkbox
                  checked={on}
                  disabled={held.includes(one.id)}
                  onCheckedChange={(next) =>
                    setChosen((before) => {
                      const after = new Map(before);
                      if (next) after.set(one.id, one);
                      else after.delete(one.id);
                      return after;
                    })
                  }
                />
                <span className='flex min-w-0 flex-col text-14'>
                  <span className='break-words'>{`${one.number} ${one.assetName}`}</span>
                  <span className='text-12 text-muted-foreground'>
                    {one.names.location[one.location] ?? ''}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {found.length >= limit ? (
        <Button
          type='button'
          variant='ghost'
          className='mt-2 pointer-coarse:h-11'
          onClick={() => setLimit(limit + PAGE)}
        >
          {t('stockShort.move.moreRows')}
        </Button>
      ) : null}
    </DocDialog>
  );
}
