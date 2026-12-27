import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Plus, Trash2, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { ChoiceSelect, type Choice } from '#components/approval/choice-select';
import { AmountInput } from '#components/amount-input';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import { amountWords } from '#lib/grouped-number';
import { cn } from '#lib/utils';

/** How a field is compared: money and counts, dates, yes or no, anything else as words. */
export type SentenceFamily = 'num' | 'date' | 'bool' | 'text';

/** What a condition may say about a field. */
export type SentenceOp =
  | 'eq'
  | 'ne'
  | 'in'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'within'
  | 'empty'
  | 'notEmpty';

export interface SentenceField {
  readonly name: string;
  /** Already translated. */
  readonly title: string;
  readonly family: SentenceFamily;
  /** The field holds a person's or a unit's id. */
  readonly ref?: 'user' | 'unit';
  /** `GET` endpoint of the catalog the field points to (`documents/:type/options/:field`): a real list to pick from. */
  readonly optionsSource?: string;
  /** A closed set of values with their names. */
  readonly options?: readonly {
    readonly value: string;
    readonly title: string;
  }[];
  /** An amount of money: one-tap amounts under the box. */
  readonly money?: boolean;
  /** Fields with the same group sit under one heading in the list of fields. */
  readonly group?: string;
}

export interface SentenceCondition {
  readonly field: string;
  readonly op: SentenceOp;
  readonly value?: string | number | boolean | readonly (string | number)[];
}

/** Names of the records the conditions point at, and where to remember the ones the person picks. */
export interface SentenceNames {
  readonly users: Readonly<Record<string, string>>;
  readonly units: Readonly<Record<string, string>>;
  readonly catalogs?: Readonly<Record<string, string>>;
  readonly learnUsers: (
    people: readonly { readonly id: string; readonly name: string }[],
  ) => void;
  readonly learnUnit: (id: string, title: string) => void;
  readonly learnCatalogs?: (
    records: readonly { readonly id: string; readonly name: string }[],
  ) => void;
}

/** What a person-picker is given; the page supplies its own (the picker lives with the organisation pages). */
export interface PeoplePickerProps {
  readonly id: string;
  readonly label: string;
  readonly multiple: boolean;
  readonly placeholder: string;
  readonly disabled?: boolean;
  readonly invalid: boolean;
  readonly value: readonly { readonly id: string; readonly name: string }[];
  readonly onChange: (
    people: readonly { readonly id: string; readonly name: string }[],
  ) => void;
}

/** A condition row of the editor: one condition, or "từ A" and "đến B" on one field shown as one range. */
interface Row {
  readonly start: number;
  readonly span: 1 | 2;
  readonly between: boolean;
}

const SUGGESTED = [10e6, 50e6, 100e6, 500e6] as const;

/** Group the stored conditions into editor rows: a "từ" directly followed by an "đến" on the same field is a range. */
function rowsOf(conditions: readonly SentenceCondition[]): readonly Row[] {
  const rows: Row[] = [];
  for (let index = 0; index < conditions.length; index += 1) {
    const item = conditions[index];
    const next = conditions[index + 1];
    if (item.op === 'gte' && next?.op === 'lte' && next.field === item.field) {
      rows.push({ start: index, span: 2, between: true });
      index += 1;
    } else rows.push({ start: index, span: 1, between: false });
  }
  return rows;
}

/** The tests a field offers by default; a page may narrow them (`opsFor`). */
function defaultOps(field: SentenceField | undefined): readonly SentenceOp[] {
  if (!field) return ['eq', 'ne'];
  if (field.family === 'num' || field.family === 'date')
    return ['gt', 'gte', 'lt', 'eq', 'ne', 'empty', 'notEmpty'];
  if (field.family === 'bool') return ['eq', 'ne'];
  if (field.ref === 'unit') return ['eq', 'ne', 'within', 'empty', 'notEmpty'];
  return ['eq', 'ne', 'in', 'empty', 'notEmpty'];
}

/** The tests a field offers, by the words of its kind; a test already stored stays offered so nothing is lost. */
function opChoices(
  field: SentenceField | undefined,
  ops: readonly SentenceOp[],
  range: boolean,
  current: SentenceOp | 'between',
  t: (key: string) => string,
): Choice[] {
  const family = field?.family;
  const all: (SentenceOp | 'between')[] = [...ops];
  if (range && (family === 'num' || family === 'date')) {
    const at = all.indexOf('lt');
    all.splice(at < 0 ? all.length : at + 1, 0, 'between');
  }
  if (!all.includes(current)) all.push(current);
  const key = family === 'num' || family === 'date' ? family : 'text';
  return all.map((op) => ({
    value: op,
    label: t(`conditionEditor.${key}.${op}`),
  }));
}

/** A list of typed values as small tags; Enter, a comma or leaving the box adds one. */
function TagInput({
  values,
  onChange,
  invalid,
  disabled,
  placeholder,
  path,
}: {
  readonly values: readonly string[];
  readonly onChange: (values: string[]) => void;
  readonly invalid: boolean;
  readonly disabled?: boolean;
  readonly placeholder: string;
  readonly path: string;
}): ReactElement {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const commit = () => {
    const next = text
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item && !values.includes(item));
    setText('');
    if (next.length) onChange([...values, ...next]);
  };
  return (
    <div
      className={cn(
        'flex min-h-9 min-w-0 flex-wrap items-center gap-1.5 rounded-md border bg-background px-2 py-1 pointer-coarse:min-h-11',
        invalid && 'border-destructive',
      )}
    >
      {values.map((value) => (
        <span
          key={value}
          className='inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-sm'
        >
          <span className='min-w-0 truncate'>{value}</span>
          {disabled ? null : (
            <button
              type='button'
              aria-label={t('conditionEditor.remove')}
              className='-mr-1 inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-hover pointer-coarse:size-8'
              onClick={() => onChange(values.filter((item) => item !== value))}
            >
              <X className='size-3.5' aria-hidden />
            </button>
          )}
        </span>
      ))}
      <input
        value={text}
        disabled={disabled}
        data-flow-path={path}
        aria-invalid={invalid || undefined}
        placeholder={values.length ? undefined : placeholder}
        className='min-w-24 flex-1 bg-transparent text-sm outline-none'
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            commit();
          }
          if (event.key === 'Backspace' && !text && values.length)
            onChange(values.slice(0, -1));
        }}
      />
    </div>
  );
}

interface RefOption {
  readonly id: string;
  readonly name: string;
  readonly code?: string | null;
}

/**
 * Chooses records of a catalog a condition names (a supplier, a cost centre) from the real list: the chosen ones are
 * tags, a search box finds more on the server (`GET documents/:type/options/:field`), one or several by the test.
 */
function RefPicker({
  source,
  values,
  multiple,
  onChange,
  learn,
  known,
  invalid,
  disabled,
  placeholder,
  path,
}: {
  readonly source: string;
  readonly values: readonly string[];
  readonly multiple: boolean;
  readonly onChange: (ids: string[]) => void;
  readonly learn: (records: readonly RefOption[]) => void;
  readonly known: Readonly<Record<string, string>>;
  readonly invalid: boolean;
  readonly disabled?: boolean;
  readonly placeholder: string;
  readonly path: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<readonly RefOption[]>([]);
  // Names of ids the form already holds (a flow opened to edit) are fetched once.
  const unknown = values.filter((id) => !known[id]).join(',');
  useEffect(() => {
    if (!unknown) return;
    let live = true;
    void api
      .request<{ data: RefOption[] }>({
        path: `${source}?ids=${encodeURIComponent(unknown)}`,
      })
      .then((reply) => {
        if (live) learn(reply.data);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, learn, source, unknown]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(
      () => {
        void api
          .request<{ data: RefOption[] }>({
            path: `${source}?search=${encodeURIComponent(text)}`,
          })
          .then((reply) => {
            if (!live) return;
            learn(reply.data);
            setFound(reply.data);
          })
          .catch(() => undefined);
      },
      text ? 200 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [api, learn, open, source, text]);
  const choose = (id: string): void => {
    onChange(multiple ? [...values.filter((item) => item !== id), id] : [id]);
    setText('');
    if (!multiple) setOpen(false);
  };
  return (
    <div className='relative min-w-0'>
      <div
        className={cn(
          'flex min-h-9 min-w-0 flex-wrap items-center gap-1.5 rounded-md border bg-background px-2 py-1 pointer-coarse:min-h-11',
          invalid && 'border-destructive',
        )}
      >
        {values.map((id) => (
          <span
            key={id}
            className='inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-sm'
          >
            <span className='min-w-0 truncate'>{known[id] ?? '…'}</span>
            {disabled ? null : (
              <button
                type='button'
                aria-label={t('conditionEditor.remove')}
                className='-mr-1 inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-hover pointer-coarse:size-8'
                onClick={() => onChange(values.filter((item) => item !== id))}
              >
                <X className='size-3.5' aria-hidden />
              </button>
            )}
          </span>
        ))}
        <input
          value={text}
          disabled={disabled}
          data-flow-path={path}
          aria-invalid={invalid || undefined}
          placeholder={values.length ? undefined : placeholder}
          className='min-w-24 flex-1 bg-transparent text-sm outline-none'
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
          }}
        />
      </div>
      {open ? (
        <ul
          role='listbox'
          className='absolute inset-x-0 z-30 mt-1 max-h-56 overflow-auto rounded-md border bg-popover p-1 text-sm shadow-md'
        >
          {found.length === 0 ? (
            <li className='px-2 py-2 text-muted-foreground'>
              {t('conditionEditor.nothing')}
            </li>
          ) : (
            found.map((option) => (
              <li
                key={option.id}
                role='option'
                aria-selected={values.includes(option.id)}
              >
                <button
                  type='button'
                  className={cn(
                    'flex min-h-9 w-full items-center gap-2 rounded-sm px-2 text-left hover:bg-hover pointer-coarse:min-h-11',
                    values.includes(option.id) && 'bg-primary/10 text-primary',
                  )}
                  // Keeps the box focused, so the list does not close before the click lands.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(option.id)}
                >
                  {option.code ? (
                    <span className='shrink-0 text-muted-foreground'>
                      {option.code}
                    </span>
                  ) : null}
                  <span className='min-w-0 truncate'>{option.name}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

/** What a page gives the editor besides the conditions themselves. */
export interface ConditionSentencesProps {
  readonly conditions: readonly SentenceCondition[];
  readonly onChange: (conditions: readonly SentenceCondition[]) => void;
  readonly fields: readonly SentenceField[];
  readonly names: SentenceNames;
  /** Draws the person picker (it lives with the organisation pages, so the page passes it in). */
  readonly renderPeople: (props: PeoplePickerProps) => ReactNode;
  readonly readOnly?: boolean;
  /** Translation key of the refusal at a path inside the row (`${path}.value`), or undefined. */
  readonly problem?: (path: string) => string | undefined;
  /** `conditions` or `levels.2.conditions`: the prefix of every row's path. */
  readonly path: string;
  /** Said when there are no conditions yet; omitted when the page never shows an empty editor. */
  readonly emptyText?: string;
  /** Puts the cursor in the first row's value box. */
  readonly autoFocus?: boolean;
  readonly maxConditions?: number;
  /** Narrows the tests a field offers; default `defaultOps`. */
  readonly opsFor?: (field: SentenceField | undefined) => readonly SentenceOp[];
  /** Offers "trong khoảng" on numbers and dates (stored as a "từ" and an "đến" on one field). */
  readonly ranges?: boolean;
  /** Without a list of fields (no right to read it) the field is typed as a plain name. */
  readonly freeField?: boolean;
  /** Said in the empty field and value boxes; default "Chọn trường" and "Chọn giá trị" (`conditionEditor.pickField`, `pickValue`). */
  readonly fieldPlaceholder?: string;
  readonly valuePlaceholder?: string;
  /** A stable key for the row starting at this condition, when the page keeps one (numbering drafts do). */
  readonly rowKey?: (index: number) => string;
}

/**
 * Conditions written as sentences, shared by every screen that says "when": the approval flows and the numbering
 * series. Every row reads "Tổng thanh toán [trên] [500 triệu]"; the tests are worded by the kind of field, the value
 * control follows the field, a money field offers one-tap amounts and takes "500tr". All rows must hold. A row is one
 * line when the container is wide and wraps by itself when it is not; its delete button stays on its first line.
 */
export function ConditionSentences(
  props: ConditionSentencesProps,
): ReactElement {
  const { t } = useTranslation();
  const {
    conditions,
    onChange,
    fields,
    readOnly,
    path,
    emptyText,
    autoFocus,
    maxConditions = 10,
    opsFor = defaultOps,
    ranges = false,
    freeField = false,
    rowKey,
  } = props;
  const rows = rowsOf(conditions);
  const unused = fields.find(
    (field) => !conditions.some((item) => item.field === field.name),
  );
  const startOf = (field: SentenceField | undefined): SentenceCondition => {
    const ops = opsFor(field);
    const wide = field?.family === 'num' || field?.family === 'date';
    const op = wide && ops.includes('gt') ? 'gt' : (ops[0] ?? 'eq');
    return {
      field: field?.name ?? '',
      op,
      value: field?.family === 'bool' ? 'true' : '',
    };
  };
  const target = unused ?? fields[0];
  return (
    <div className='@container/cond grid gap-3'>
      {conditions.length === 0 && emptyText ? (
        <p className='text-sm text-muted-foreground'>{emptyText}</p>
      ) : null}
      {rows.map((row, index) => (
        <SentenceRow
          // Rows have no id of their own; the page may give one, else the index is stable while a row is edited in place.
          key={rowKey ? rowKey(row.start) : index}
          row={row}
          props={props}
          ops={opsFor}
          ranges={ranges}
          freeField={freeField}
          path={`${path}.${row.start}`}
          autoFocus={Boolean(autoFocus) && index === 0}
          onChange={(next) =>
            onChange([
              ...conditions.slice(0, row.start),
              ...next,
              ...conditions.slice(row.start + row.span),
            ])
          }
        />
      ))}
      {!readOnly &&
      conditions.length < maxConditions &&
      (target || freeField) ? (
        <button
          type='button'
          className='inline-flex min-h-9 items-center gap-1 justify-self-start text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
          onClick={() => onChange([...conditions, startOf(target)])}
        >
          <Plus className='size-4' aria-hidden />
          {t(
            conditions.length === 0
              ? 'conditionEditor.first'
              : 'conditionEditor.another',
          )}
        </button>
      ) : null}
    </div>
  );
}

function SentenceRow({
  row,
  props,
  ops: opsFor,
  ranges,
  freeField,
  path,
  autoFocus,
  onChange,
}: {
  readonly row: Row;
  readonly props: ConditionSentencesProps;
  readonly ops: (field: SentenceField | undefined) => readonly SentenceOp[];
  readonly ranges: boolean;
  readonly freeField: boolean;
  readonly path: string;
  readonly autoFocus: boolean;
  readonly onChange: (next: readonly SentenceCondition[]) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const id = useId();
  const { conditions, fields, names, renderPeople } = props;
  const readOnly = Boolean(props.readOnly);
  const problem = props.problem ?? (() => undefined);
  const condition = conditions[row.start];
  const upper = row.between ? conditions[row.start + 1] : undefined;
  const field = fields.find((item) => item.name === condition.field);
  const family = field?.family ?? 'text';
  const op: SentenceOp | 'between' = row.between ? 'between' : condition.op;
  const needsValue = op !== 'empty' && op !== 'notEmpty';
  const valueError = problem(`${path}.value`);
  const invalid = Boolean(valueError);
  const set = (next: SentenceCondition): void => onChange([next]);
  const defaultOp = (next: SentenceField | undefined): SentenceOp => {
    const list = opsFor(next);
    const wide = next?.family === 'num' || next?.family === 'date';
    return wide && list.includes('gt') ? 'gt' : (list[0] ?? 'eq');
  };

  const changeField = (name: string): void => {
    const next = fields.find((item) => item.name === name);
    const keeps =
      (next?.family ?? 'text') === family &&
      !row.between &&
      next?.ref === field?.ref &&
      opsFor(next).includes(condition.op);
    set({
      field: name,
      op: keeps ? condition.op : defaultOp(next),
      value: next?.family === 'bool' ? 'true' : '',
    });
  };

  const changeOp = (next: string): void => {
    if (next === 'between') {
      onChange([
        { field: condition.field, op: 'gte', value: condition.value ?? '' },
        { field: condition.field, op: 'lte', value: '' },
      ]);
      return;
    }
    const old = condition.value;
    const list: readonly (string | number)[] = Array.isArray(old)
      ? (old as readonly (string | number)[])
      : [];
    let value: SentenceCondition['value'];
    if (next === 'empty' || next === 'notEmpty') value = undefined;
    else if (next === 'in')
      value = list.length
        ? list
        : old === undefined || old === ''
          ? []
          : [String(old)];
    else value = Array.isArray(old) ? (list[0] ?? '') : old;
    set({ field: condition.field, op: next as SentenceOp, value });
  };

  const numberBox = (
    value: SentenceCondition['value'],
    write: (value: number | string) => void,
    first: boolean,
  ): ReactElement =>
    family === 'date' ? (
      <Input
        id={first ? `${id}-value` : undefined}
        type='date'
        disabled={readOnly}
        aria-invalid={invalid || undefined}
        data-flow-path={first ? `${path}.value` : undefined}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => write(event.target.value)}
        className='pointer-coarse:min-h-11'
      />
    ) : (
      <AmountInput
        id={first ? `${id}-value` : undefined}
        disabled={readOnly}
        autoFocus={first && autoFocus}
        placeholder={t('conditionEditor.amountPlaceholder')}
        aria-invalid={invalid || undefined}
        data-flow-path={first ? `${path}.value` : undefined}
        value={
          typeof value === 'number' || typeof value === 'string'
            ? value
            : undefined
        }
        onValue={write}
        className='pointer-coarse:min-h-11'
      />
    );

  const listOf = (value: SentenceCondition['value']): string[] =>
    (Array.isArray(value) ? value : value ? [value] : []).map(String);

  let value: ReactNode = null;
  if (needsValue) {
    if (op === 'between' && upper) {
      value = (
        <div className='flex min-w-0 flex-1 basis-56 items-start gap-2'>
          <div className='min-w-0 flex-1'>
            {numberBox(
              condition.value,
              (next) => onChange([{ ...condition, value: next }, upper]),
              true,
            )}
          </div>
          <span className='pt-2 text-sm text-muted-foreground pointer-coarse:pt-3'>
            {t('conditionEditor.to')}
          </span>
          <div className='min-w-0 flex-1'>
            {numberBox(
              upper.value,
              (next) => onChange([condition, { ...upper, value: next }]),
              false,
            )}
          </div>
        </div>
      );
    } else if (field?.ref === 'unit') {
      value = (
        <OrgUnitPicker
          id={`${id}-value`}
          label={t('conditionEditor.value')}
          value={
            typeof condition.value === 'string' && condition.value
              ? condition.value
              : null
          }
          valueLabel={
            typeof condition.value === 'string'
              ? names.units[condition.value]
              : undefined
          }
          disabled={readOnly}
          invalid={invalid}
          onChange={(unit, option) => {
            if (unit && option) names.learnUnit(unit, option.title);
            set({ ...condition, value: unit ?? '' });
          }}
        />
      );
    } else if (field?.ref === 'user') {
      const many = op === 'in';
      value = (
        <div className={cn('min-w-0 flex-1', many ? 'basis-full' : 'basis-40')}>
          {renderPeople({
            id: `${id}-value`,
            label: t('conditionEditor.value'),
            multiple: many,
            placeholder: t('conditionEditor.pickPeople'),
            disabled: readOnly,
            invalid,
            value: listOf(condition.value).map((personId) => ({
              id: personId,
              name: names.users[personId] ?? personId,
            })),
            onChange: (people) => {
              names.learnUsers(people);
              set({
                ...condition,
                value: many
                  ? people.map((person) => person.id)
                  : (people.at(-1)?.id ?? ''),
              });
            },
          })}
        </div>
      );
    } else if (field?.optionsSource) {
      const many = op === 'in';
      value = (
        <div className='min-w-0 flex-1 basis-full'>
          <RefPicker
            source={field.optionsSource}
            values={listOf(condition.value)}
            multiple={many}
            known={names.catalogs ?? {}}
            learn={names.learnCatalogs ?? (() => undefined)}
            invalid={invalid}
            disabled={readOnly}
            placeholder={t('conditionEditor.pickRecords')}
            path={`${path}.value`}
            onChange={(next) =>
              set({ ...condition, value: many ? next : (next[0] ?? '') })
            }
          />
        </div>
      );
    } else if (field?.options?.length) {
      const many = op === 'in';
      const chosen = listOf(condition.value);
      value = many ? (
        <div className='flex min-w-0 flex-1 basis-full flex-wrap gap-1.5'>
          {field.options.map((option) => {
            const on = chosen.includes(option.value);
            return (
              <Button
                key={option.value}
                type='button'
                variant='outline'
                size='sm'
                disabled={readOnly}
                aria-pressed={on}
                className={cn(
                  'pointer-coarse:min-h-11',
                  on && 'border-primary bg-primary/10 text-primary',
                )}
                onClick={() =>
                  set({
                    ...condition,
                    value: on
                      ? chosen.filter((item) => item !== option.value)
                      : [...chosen, option.value],
                  })
                }
              >
                {option.title}
              </Button>
            );
          })}
        </div>
      ) : (
        <div className='min-w-0 flex-1 basis-40'>
          <ChoiceSelect
            ariaLabel={t('conditionEditor.value')}
            placeholder={
              props.valuePlaceholder ?? t('conditionEditor.pickValue')
            }
            value={chosen[0] ?? null}
            disabled={readOnly}
            invalid={invalid}
            path={`${path}.value`}
            options={field.options.map((option) => ({
              value: option.value,
              label: option.title,
            }))}
            onChange={(next) => set({ ...condition, value: next })}
          />
        </div>
      );
    } else if (family === 'bool') {
      const on = String(condition.value ?? 'true') !== 'false';
      value = (
        <label className='flex min-h-9 items-center gap-2 text-sm pointer-coarse:min-h-11'>
          <Switch
            checked={on}
            disabled={readOnly}
            onCheckedChange={(checked) =>
              set({ ...condition, value: String(checked) })
            }
          />
          {t(on ? 'conditionEditor.yes' : 'conditionEditor.no')}
        </label>
      );
    } else if (family === 'num' || family === 'date') {
      value = (
        <div className='min-w-0 flex-1 basis-40'>
          {numberBox(
            condition.value,
            (next) => set({ ...condition, value: next }),
            true,
          )}
        </div>
      );
    } else if (op === 'in') {
      value = (
        <div className='min-w-0 flex-1 basis-full'>
          <TagInput
            values={listOf(condition.value)}
            onChange={(values) => set({ ...condition, value: values })}
            invalid={invalid}
            disabled={readOnly}
            placeholder={t('conditionEditor.typeValue')}
            path={`${path}.value`}
          />
        </div>
      );
    } else {
      value = (
        <div className='min-w-0 flex-1 basis-40'>
          <Input
            id={`${id}-value`}
            disabled={readOnly}
            autoFocus={autoFocus}
            placeholder={
              props.valuePlaceholder ?? t('conditionEditor.pickValue')
            }
            aria-invalid={invalid || undefined}
            data-flow-path={`${path}.value`}
            value={
              Array.isArray(condition.value)
                ? condition.value.join(', ')
                : String(condition.value ?? '')
            }
            onChange={(event) =>
              set({ ...condition, value: event.target.value })
            }
            className='pointer-coarse:min-h-11'
          />
        </div>
      );
    }
  }

  // One-tap amounts under a money box, so the usual thresholds need no typing.
  const moneyish =
    family === 'num' && field?.money && needsValue && op !== 'between';
  const current =
    typeof condition.value === 'number' ? condition.value : undefined;
  const opList = opChoices(field, opsFor(field), ranges, op, t);

  return (
    <div className='grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-2 @md/cond:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)_auto]'>
      <div className='min-w-0'>
        {fields.length === 0 && freeField ? (
          <Input
            aria-label={t('conditionEditor.fieldName')}
            disabled={readOnly}
            data-flow-path={`${path}.field`}
            aria-invalid={Boolean(problem(`${path}.field`)) || undefined}
            value={condition.field}
            placeholder={
              props.fieldPlaceholder ?? t('conditionEditor.fieldName')
            }
            onChange={(event) =>
              set({ ...condition, field: event.target.value })
            }
            className='pointer-coarse:min-h-11'
          />
        ) : (
          <ChoiceSelect
            ariaLabel={t('conditionEditor.field')}
            placeholder={
              props.fieldPlaceholder ?? t('conditionEditor.pickField')
            }
            value={condition.field}
            disabled={readOnly}
            path={`${path}.field`}
            invalid={Boolean(problem(`${path}.field`))}
            onChange={changeField}
            options={fields.map((item) => ({
              value: item.name,
              label: item.title,
              group: item.group,
            }))}
            searchable={fields.length >= 12}
          />
        )}
      </div>
      <div className='col-span-2 row-start-2 flex min-w-0 flex-wrap items-start gap-2 @md/cond:col-span-1 @md/cond:row-start-auto'>
        {family === 'bool' && op === 'eq' ? null : (
          <ChoiceSelect
            ariaLabel={t('conditionEditor.op')}
            value={op}
            disabled={readOnly}
            path={`${path}.op`}
            className='w-auto min-w-28'
            onChange={changeOp}
            options={opList}
          />
        )}
        {value}
      </div>
      {readOnly ? null : (
        <Button
          type='button'
          variant='ghost'
          size='icon'
          className='col-start-2 row-start-1 pointer-coarse:size-11 @md/cond:col-start-auto @md/cond:row-start-auto'
          aria-label={t('conditionEditor.remove')}
          onClick={() => onChange([])}
        >
          <Trash2 aria-hidden />
        </Button>
      )}
      {moneyish ? (
        <div className='col-span-full flex flex-wrap gap-1.5'>
          {SUGGESTED.map((amount) => (
            <Button
              key={amount}
              type='button'
              variant='outline'
              size='sm'
              disabled={readOnly}
              aria-pressed={current === amount}
              className={cn(
                'pointer-coarse:min-h-11',
                current === amount &&
                  'border-primary bg-primary/10 text-primary',
              )}
              onClick={() => set({ ...condition, value: amount })}
            >
              {amountWords(amount, i18n.language, t)}
            </Button>
          ))}
        </div>
      ) : null}
      {valueError ? (
        <p className='col-span-full text-sm text-destructive'>
          {t(valueError)}
        </p>
      ) : null}
    </div>
  );
}
