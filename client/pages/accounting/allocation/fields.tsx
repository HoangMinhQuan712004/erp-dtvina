import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheck, Info, Split, TriangleAlert } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';

import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocGrid,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';
import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { Alert, AlertTitle } from '#components/ui/alert';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import { formatAmount } from '../../catalogs/form-model.js';
import { LinesEditor, type LinesSpec } from '../../catalogs/lines-editor.js';
import { fieldId } from '../../catalogs/noun.js';
import { DocControl } from '../payments/doc-control.js';
import { dayText } from '#lib/day-text';
import { readValue } from '../payments/read-value.js';
import { ALLOCATION_KEY, ALLOCATION_LINES } from './config.js';
import { percentTotal } from './total.js';

export interface AllocationBarProps {
  readonly onSave: () => void;
  readonly onSaveApprove?: () => void;
  readonly busy?: boolean;
  readonly edited: number;
  readonly onDiscard?: () => void;
  /** The page already binds Ctrl S (a record page does). */
  readonly pageSaves?: boolean;
}

/** cost_center_allocation.json's table: the cost centre and its share. */
const LINES_SPEC: LinesSpec = {
  tableFrom: 520,
  emptyIcon: Split,
  quickRemove: true,
  enterField: 'percentage',
  cells: [
    { fields: ['costCenter'], width: 'minmax(0,1fr)', need: 14, main: true },
    {
      fields: ['percentage'],
      width: '8.5rem',
      need: 8.5,
      main: true,
      unit: () => 'percent' as const,
    },
  ],
};

const TOTAL = 100;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/**
 * The warning ERPNext says after the save (`validate_backdated_allocation`): an approved allocation of the same main centre
 * starts on or after this one's day, so this one applies up to the day before it. Asked from the server for the two cells.
 */
function useLaterAllocation(
  mainCostCenter: string,
  validFrom: string,
  exceptId?: string,
): { readonly allocation: string; readonly from: string } | undefined {
  const api = useApiClient();
  const [later, setLater] = useState<{
    readonly allocation: string;
    readonly from: string;
  }>();
  const asked =
    Boolean(mainCostCenter) && /^\d{4}-\d{2}-\d{2}$/u.test(validFrom);
  useEffect(() => {
    let live = true;
    if (!asked) return undefined;
    void api
      .request<{
        data: {
          reason: string;
          metadata: { allocation?: string; validFrom?: string };
        }[];
      }>({
        path: 'accounting/costCenterAllocations/warnings',
        query: { mainCostCenter, validFrom, exceptId },
      })
      .then(({ data }) => {
        const found = data.find((item) => item.reason === 'FUTURE_ALLOCATION');
        if (live)
          setLater(
            found
              ? {
                  allocation: String(found.metadata.allocation ?? ''),
                  from: String(found.metadata.validFrom ?? ''),
                }
              : undefined,
          );
      })
      .catch(() => live && setLater(undefined));
    return () => {
      live = false;
    };
  }, [api, asked, mainCostCenter, validFrom, exceptId]);
  return asked ? later : undefined;
}

/**
 * The head and the table of a cost centre allocation: the main cost centre, the day it takes effect and the share of each cost
 * centre it spreads to, which must total 100. A draft is typed in; an approved allocation is read with the same cells.
 */
export function AllocationFields({
  description,
  draft,
  onChange,
  problems = {},
  refs,
  idPrefix,
  bar,
  recordId,
  after,
}: {
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the allocation reads only. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems?: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
  readonly idPrefix: string;
  readonly bar?: AllocationBarProps;
  /** The saved allocation, left out of the "later allocation" search. */
  readonly recordId?: string;
  readonly after?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const editing = Boolean(onChange);
  const values = draft.values;
  const line = description.lines.find((item) => item.key === ALLOCATION_LINES);
  const rows = draft.lines[ALLOCATION_LINES] ?? [];
  const byName = new Map<string, DescribedField>(
    description.fields.map((field) => [field.name, field]),
  );
  const later = useLaterAllocation(
    values.mainCostCenter ?? '',
    values.validFrom ?? '',
    recordId,
  );
  const total = percentTotal(rows);
  const anyRow = rows.some((row) => row.values.costCenter);

  const cell = (name: string): ReactElement | null => {
    const field = byName.get(name);
    if (!field) return null;
    const label = t(field.title);
    const error = problems[name];
    const id = fieldId(idPrefix, name);
    if (!editing) {
      const text =
        field.type === 'date' && values[name]
          ? dayText(values[name])
          : readValue(field, values[name] ?? '', refs, t);
      return (
        <DocField key={name} name={name} label={label} span={2}>
          <p className='min-h-8 text-sm leading-8 break-words'>{text || '—'}</p>
        </DocField>
      );
    }
    return (
      <DocField
        key={name}
        name={name}
        label={label}
        required={field.required}
        error={error}
        span={2}
        htmlFor={id}
      >
        <DocControl
          docType={ALLOCATION_KEY}
          field={field}
          id={id}
          label={label}
          value={values[name] ?? ''}
          onChange={(next) =>
            onChange?.({ ...draft, values: { ...draft.values, [name]: next } })
          }
          head={values}
          refs={refs}
          invalid={Boolean(error)}
          describedBy={error ? `${id}-error` : undefined}
          clearable={!field.required}
          className='w-full min-w-0'
        />
      </DocField>
    );
  };

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const head = byName.get(path);
    return {
      field: path,
      label: `${head ? t(head.title) : t('accounting.costCenterAllocation.lines.allocationPercentages')}: ${message}`,
    };
  });

  const sumRight = near(total, TOTAL);
  const totalLine =
    anyRow || editing ? (
      <p
        data-slot='allocation-total'
        data-ok={sumRight || undefined}
        className={
          sumRight
            ? 'flex items-center gap-2 text-sm text-(--status-success-fg)'
            : rows.length > 0
              ? 'flex items-center gap-2 text-sm text-destructive'
              : // Nothing entered yet: a reminder of the rule, not an error.
                'flex items-center gap-2 text-sm text-muted-foreground'
        }
      >
        {sumRight ? (
          <CircleCheck aria-hidden className='size-4 shrink-0' />
        ) : rows.length === 0 ? (
          <Info aria-hidden className='size-4 shrink-0' />
        ) : (
          <TriangleAlert aria-hidden className='size-4 shrink-0' />
        )}
        <span className='tabular-nums'>
          {rows.length === 0
            ? t('accounting.costCenterAllocation.screen.totalHint')
            : sumRight
            ? t('accounting.costCenterAllocation.screen.totalOk', {
                total: formatAmount(String(total), 'vi'),
              })
            : t('accounting.costCenterAllocation.screen.totalOff', {
                total: formatAmount(String(total), 'vi'),
                rest: formatAmount(String(Math.round((TOTAL - total) * 1e6) / 1e6), 'vi'),
              })}
        </span>
      </p>
    ) : null;

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          {later ? (
            <Alert data-slot='allocation-later' className='border-(--status-warning-fg)/40'>
              <TriangleAlert aria-hidden />
              <AlertTitle>
                {t('accounting.costCenterAllocation.screen.later', {
                  allocation: later.allocation,
                  from: dayText(later.from),
                })}
              </AlertTitle>
            </Alert>
          ) : null}
          <DocGrid>
            {cell('mainCostCenter')}
            {cell('validFrom')}
          </DocGrid>
          {line ? (
            <div className='grid min-w-0 gap-2' data-slot='allocation-lines'>
              <LinesEditor
                spec={LINES_SPEC}
                place={{ module: 'accounting' }}
                catalog={ALLOCATION_KEY}
                line={line}
                rows={rows}
                onChange={
                  onChange
                    ? (next) =>
                        onChange({
                          ...draft,
                          lines: { ...draft.lines, [ALLOCATION_LINES]: next },
                        })
                    : undefined
                }
                problems={problems}
                refs={refs}
                parent={values}
              />
              {totalLine}
            </div>
          ) : null}
        </div>
      }
      after={after}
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
              label: t('accounting.costCenterAllocation.screen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.costCenterAllocation.screen.saveApprove'),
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
