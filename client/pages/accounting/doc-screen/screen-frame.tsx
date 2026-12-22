import { Fragment, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { dayTimeText } from '#lib/day-text';
import { cn } from '#lib/utils';

import {
  DocBar,
  DocErrorStrip,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';
import { PropertyGroup } from '#components/record-frame/groups';

import { BAND_FRAME, BAND_ROW } from '../band-grid.js';
import type { CellOptions, ScreenCells } from './cells.js';
import type { ScreenBar } from './types.js';

/** A field of the band or of a group: its name and how its cell is drawn (`switch`: a yes/no cell). */
export type FrameField =
  | string
  | {
      readonly name: string;
      readonly options?: CellOptions;
      readonly switch?: boolean;
      /** A cell the screen draws itself (a picker with a lookup): `node` while written, `text` as the fact when read. */
      readonly node?: ReactNode;
      readonly text?: ReactNode;
      readonly label?: string;
    };

/** A titled group of the property column (record-layout.md rules 10 and 27): Tiền, Kế toán, Khác. */
export interface FrameGroup {
  readonly key: string;
  readonly title: string;
  readonly fields?: readonly FrameField[];
  /** A group with a body of its own (a figure, a link); it is drawn as given. */
  readonly node?: ReactNode;
  /** Whether `node` holds something to show (a read view draws no group with nothing in it, rule 18). */
  readonly filled?: boolean;
  /** A summary group stands above the tabs under 64rem (Tiền, Thanh toán). */
  readonly summary?: boolean;
  readonly stacked?: boolean;
}

const nameOf = (field: FrameField): string =>
  typeof field === 'string' ? field : field.name;
const optionsOf = (field: FrameField): CellOptions =>
  typeof field === 'string' ? {} : (field.options ?? {});

/** Whether a field has something to read (a switch only when on): a read view draws nothing else (rule 18). */
function hasValue(
  cells: ScreenCells,
  field: FrameField,
  keepEmpty = false,
): boolean {
  const name = nameOf(field);
  if (typeof field !== 'string' && field.node !== undefined)
    return typeof field.text === 'string'
      ? field.text.trim() !== ''
      : Boolean(field.text);
  if (!cells.field(name)) return false;
  const value = (cells.values[name] ?? '').trim();
  if (typeof field !== 'string' && field.switch) return value === 'true';
  return keepEmpty || value !== '';
}

/** A stored day or day and time is written as the app writes every day, never as `2026-12-07T07:00:00.000` (rule 33). */
function shownText(text: ReactNode): ReactNode {
  return typeof text === 'string' ? dayTimeText(text) : text;
}

/**
 * The facts line of a record that is read (rules 3 and 28): the band's fields and any more, as muted label and value on one
 * wrapping line, whole pairs never split. A field with nothing is not drawn (rule 18).
 */
function Facts({
  cells,
  fields,
}: {
  readonly cells: ScreenCells;
  readonly fields: readonly FrameField[];
}): ReactElement | null {
  const shown = fields.filter((field) => hasValue(cells, field));
  if (!shown.length) return null;
  return (
    <dl
      data-slot='doc-facts'
      className='flex flex-wrap items-baseline gap-x-6 gap-y-1 pt-1 pb-2'
    >
      {shown.map((field) => {
        const name = nameOf(field);
        const own = typeof field !== 'string' && field.node !== undefined;
        return (
          <div
            key={name}
            data-doc-field={name}
            className='flex min-w-0 items-baseline gap-1.5'
          >
            <dt className='text-sm whitespace-nowrap text-muted-foreground'>
              {(typeof field !== 'string' ? field.label : undefined) ??
                optionsOf(field).label ??
                cells.label(name)}
            </dt>
            <dd className='min-w-0 text-[15px] font-medium break-words [&_p]:inline [&_p]:min-h-0 [&_p]:text-[15px] [&_p]:leading-6'>
              {own
                ? shownText((field as { text?: ReactNode }).text)
                : cells.control(name, {
                    ...optionsOf(field),
                    keepEmpty: true,
                  })}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * The band's main values as short text for the head's summary line (rule 38): the fields whose stored value reads as itself (a
 * date, a number, a word); a link to a catalog (a stored id) and a choice (a stored key) are left out, since this frame does not
 * hold their display text. At most four.
 */
function bandSummary(
  cells: ScreenCells,
  fields: readonly FrameField[],
): readonly string[] {
  const out: string[] = [];
  for (const field of fields) {
    if (out.length >= 4) break;
    const name = nameOf(field);
    if (typeof field !== 'string' && field.node !== undefined) {
      if (typeof field.text === 'string' && field.text.trim() !== '')
        out.push(dayTimeText(field.text));
      continue;
    }
    const described = cells.field(name);
    const value = (cells.values[name] ?? '').trim();
    if (!described || value === '') continue;
    if (
      ['string', 'integer', 'decimal', 'date', 'datetime'].includes(
        described.type,
      )
    )
      out.push(dayTimeText(value));
  }
  return out;
}

function cellOf(
  cells: ScreenCells,
  field: FrameField,
  inBand = false,
): ReactNode {
  if (typeof field !== 'string' && field.node !== undefined) return field.node;
  // Rule 37: a name that does not fit the band's cell is cut (whole in a tooltip), so the row stays 32px high.
  const options = inBand
    ? { clamp: 1 as const, ...optionsOf(field) }
    : optionsOf(field);
  return typeof field !== 'string' && field.switch
    ? cells.headSwitch(nameOf(field), options)
    : cells.head(nameOf(field), options);
}

export interface ScreenFrameProps {
  readonly cells: ScreenCells;
  readonly editing: boolean;
  readonly problems: Readonly<Record<string, string>>;
  /**
   * The required fields, in one row above the tabs while the draft is written (rule 37: one row, two when the type has more
   * than four required fields), and the facts line of the record when it is read.
   */
  readonly band: readonly FrameField[];
  /** Facts a read view adds to the line (a field that is not required, so it has no place in the band). */
  readonly facts?: readonly FrameField[];
  /** What the band cannot say (a notice, the state of a run): drawn under the band or the facts line. */
  readonly head?: ReactNode;
  readonly groups?: readonly FrameGroup[];
  readonly lines?: ReactNode;
  /** The bottom bar's own label of the main button. */
  readonly saveLabel: string;
  /** Extra buttons or notes in the strip above the lines (a refusal the type knows). */
  readonly strip?: ReactNode;
  readonly bar?: ScreenBar;
  readonly errors?: readonly DocError[];
}

/**
 * The shared body of every doc-screen record (docs/design/record-layout.md section 4, rules 3, 10, 18, 24, 27, 28, 37): the
 * band of required fields above the tabs (a facts line when read), the lines in the tab, the property column's groups, and the
 * bar at the foot. A screen only says which field goes where; it never draws its own grid of label-over-value cells or a fold.
 */
export function ScreenFrame({
  cells,
  editing,
  problems,
  band,
  facts = [],
  head,
  groups = [],
  lines,
  saveLabel,
  strip,
  bar,
  errors,
}: ScreenFrameProps): ReactElement {
  const { t } = useTranslation();
  const list: readonly DocError[] =
    errors ??
    Object.entries(problems).map(([path, message]) => ({
      field: path,
      label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
    }));

  const drawn = (group: FrameGroup): ReactElement | null => {
    const filled =
      group.node !== undefined
        ? (group.filled ?? true)
        : (group.fields ?? []).some((field) =>
            editing
              ? Boolean(cells.field(nameOf(field)))
              : hasValue(cells, field),
          );
    if (!editing && !filled) return null;
    return (
      <PropertyGroup
        key={group.key}
        title={group.title}
        // While it is written every row of a group has its label above (a mix of label-left and label-above rows in one group read as a
        // defect, UI review 2026-12-07); read, the rows are label left, value right.
        stacked={group.stacked ?? editing}
        empty={!filled}
      >
        {group.node ??
          (group.fields ?? [])
            // A read view draws no field with nothing in it (rule 18): a cell the screen draws itself (`node`) has no value to
            // test in the cells, so its `text` says (a holder or department that is not set shows no bare label).
            .filter(
              (field) =>
                editing ||
                typeof field === 'string' ||
                field.node === undefined ||
                hasValue(cells, field),
            )
            .map((field) => (
              <Fragment key={nameOf(field)}>{cellOf(cells, field)}</Fragment>
            ))}
      </PropertyGroup>
    );
  };
  const summary = groups.filter((group) => group.summary).map(drawn);
  const rest = groups.filter((group) => !group.summary).map(drawn);

  return (
    <DocumentFrame
      placement='page'
      summary={bandSummary(cells, [...band, ...facts])}
      strip={
        <>
          {editing ? <DocErrorStrip errors={list} /> : null}
          {strip}
        </>
      }
      top={
        <div className='grid min-w-0 gap-2'>
          {editing ? (
            <div className={cn('pt-2.5 pb-0.5', BAND_FRAME)}>
              <div className={BAND_ROW}>
                {band.map((field) => (
                  <Fragment key={nameOf(field)}>
                    {cellOf(cells, field, true)}
                  </Fragment>
                ))}
              </div>
            </div>
          ) : (
            <Facts cells={cells} fields={[...band, ...facts]} />
          )}
          {head}
        </div>
      }
      totals={summary.some(Boolean) ? <>{summary}</> : undefined}
      after={
        lines === undefined || !rest.some(Boolean) ? undefined : <>{rest}</>
      }
      lines={
        lines ??
        // qt-mold re-check, item 3: a card with no table (an asset without depreciation books) has nothing for the tab's body
        // once its facts stand in the band and the property column, so the tab opened blank beside a full column. The groups
        // that would stand under the money in the column stand in the body, at a reading width (a group stretched over a
        // wide body is the label-and-value grid of rule 28); the column keeps the money and "Người". Only a body with
        // nothing at all says so.
        (rest.some(Boolean) ? (
          <div
            data-slot='doc-body-groups'
            className='grid max-w-xl min-w-0 content-start gap-[22px]'
          >
            {rest}
          </div>
        ) : summary.some(Boolean) ? undefined : (
          // A body with nothing in it says so (UI review 2026-12-07, point 4) instead of leaving an empty tab.
          <p
            data-slot='doc-empty-body'
            className='rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground'
          >
            {t('doc.frame.emptyBody')}
          </p>
        ))
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={list.length}
            onNextError={() => {
              const first = list[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: saveLabel,
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}
