import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { ChoicePicker, DelayedInput } from './condition-editor.js';
import {
  listOf,
  TYPING_DELAY_MS,
  useChoiceLabel,
  useDayFormat,
  useDelayedText,
  useOperatorLabel,
  useRangeSummary,
  type ConditionRowState,
} from './condition-hooks.js';
import { DateRangeFilter } from './date-range.js';
import { categoryOf, type DataTableFilterField } from './filter-model.js';
import type { ConditionController } from './use-condition-controller.js';

/** A typed quick filter with its "contains" / "exactly" switch (table.md, "Lọc nâng cao", item 2). */
function QuickText({
  field,
  row,
  onSet,
}: {
  readonly field: DataTableFilterField;
  readonly row: ConditionRowState | undefined;
  readonly onSet: ControllerSet;
}): ReactElement {
  const { t } = useTranslation();
  const [ownMode, setOwnMode] = useState<'contains' | 'eq'>('contains');
  const mode = row?.op === 'eq' ? 'eq' : row ? 'contains' : ownMode;
  const value = typeof row?.value === 'string' ? row.value : '';
  const typing = useDelayedText(
    value,
    (text) => onSet(text.trim() ? { op: mode, value: text.trim() } : undefined),
    TYPING_DELAY_MS,
  );
  const other = mode === 'eq' ? 'contains' : 'eq';
  return (
    <InputGroup className='h-8 w-56'>
      <InputGroupInput
        aria-label={field.label}
        placeholder={field.label}
        {...typing.inputProps}
      />
      <InputGroupAddon align='inline-end'>
        <InputGroupButton
          size='xs'
          aria-label={t('dataTable.filter.matchMode', {
            label: field.label,
            mode: t(`dataTable.filter.match.${mode}`),
          })}
          className='font-normal text-muted-foreground'
          onClick={() => {
            setOwnMode(other);
            if (row && typeof row.value === 'string' && row.value)
              onSet({ op: other, value: row.value });
          }}
        >
          {t(`dataTable.filter.match.${mode}`)}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

type ControllerSet = (
  condition: Parameters<ConditionController['setQuick']>[1],
) => void;

/** A condition a quick control cannot show, such as "not empty": its summary, opening the popover to change it. */
function QuickSummary({
  field,
  row,
  onOpen,
}: {
  readonly field: DataTableFilterField;
  readonly row: ConditionRowState;
  readonly onOpen: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const opLabel = useOperatorLabel();
  const choice = useChoiceLabel(field);
  const day = useDayFormat();
  const range = useRangeSummary();
  const category = categoryOf(field);
  const value = (item: unknown) =>
    typeof item === 'boolean'
      ? t(item ? 'dataTable.filter.yes' : 'dataTable.filter.no')
      : category === 'date' && typeof item === 'string'
        ? day(item)
        : category === 'choice' && typeof item === 'string'
          ? choice(item)
          : typeof item === 'string'
            ? item
            : '';
  const shown =
    range(row.op ? { op: row.op, value: row.value } : undefined) ??
    (Array.isArray(row.value)
      ? listOf(row.value).map(value).join(', ')
      : row.value === undefined
        ? ''
        : value(row.value));
  const text = t('dataTable.filter.summary', {
    label: field.label,
    op: row.op ? opLabel(field, row.op) : '',
    value: shown,
  }).trim();
  return (
    <Button
      variant='outline'
      className='h-8 max-w-56 justify-start rounded-lg border-input bg-transparent px-2.5 font-normal'
      title={text}
      onClick={onOpen}
    >
      <span className='truncate'>{text}</span>
    </Button>
  );
}

/**
 * The quick filters on the desktop toolbar: each is the first condition on its field, the same one the popover shows
 * as a line, so editing either changes both (table.md, "Lọc nâng cao", item 2). A condition the quick control cannot
 * show is summed up instead, and opens the popover.
 */
export function DataTableQuickFilters({
  controller,
}: {
  readonly controller: ConditionController;
}): ReactElement | null {
  const { t } = useTranslation();
  const quick = controller.fields.filter((field) => field.quick);
  if (!quick.length) return null;
  return (
    <>
      {quick.map((field) => {
        const row = controller.rows.find((item) => item.field === field.name);
        const onSet: ControllerSet = (condition) =>
          controller.setQuick(field.name, condition);
        const open = () => controller.setOpen(true);
        const category = categoryOf(field);
        let control: ReactElement;
        if (category === 'text')
          control =
            !row || row.op === 'contains' || row.op === 'eq' ? (
              <QuickText field={field} row={row} onSet={onSet} />
            ) : (
              <QuickSummary field={field} row={row} onOpen={open} />
            );
        else if (category === 'choice')
          control =
            !row || row.op === 'in' ? (
              <ChoicePicker
                field={field}
                label={field.label}
                placeholder={field.label}
                className='w-44'
                value={listOf(row?.value)}
                descendants={row?.descendants !== false}
                onDescendantsChange={(descendants) =>
                  row && Array.isArray(row.value) && row.value.length
                    ? onSet({ op: 'in', value: row.value, descendants })
                    : undefined
                }
                onChange={(value) =>
                  onSet(
                    value.length
                      ? {
                          op: 'in',
                          value,
                          descendants: field.hierarchy
                            ? row?.descendants !== false
                            : undefined,
                        }
                      : undefined,
                  )
                }
              />
            ) : (
              <QuickSummary field={field} row={row} onOpen={open} />
            );
        else if (category === 'date')
          control =
            !row || row.op === 'period' || row.op === 'between' ? (
              <DateRangeFilter
                label={field.label}
                groups={field.periodGroups}
                className='w-52'
                condition={
                  row?.op ? { op: row.op, value: row.value } : undefined
                }
                onChange={(condition) => onSet(condition)}
              />
            ) : (
              <QuickSummary field={field} row={row} onOpen={open} />
            );
        else if (category === 'boolean') {
          const items = [
            { value: 'all', label: t('dataTable.filter.any') },
            { value: 'true', label: t('dataTable.filter.yes') },
            { value: 'false', label: t('dataTable.filter.no') },
          ];
          control = (
            <Select
              items={items}
              value={
                typeof row?.value === 'boolean' ? String(row.value) : 'all'
              }
              onValueChange={(next) =>
                onSet(
                  next === 'true' || next === 'false'
                    ? { op: 'eq', value: next === 'true' }
                    : undefined,
                )
              }
            >
              <SelectTrigger aria-label={field.label} className='w-44'>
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
          );
        } else
          control =
            !row || row.op === 'eq' ? (
              <DelayedInput
                numeric
                className='w-44'
                delay={TYPING_DELAY_MS}
                label={field.label}
                placeholder={field.label}
                value={typeof row?.value === 'string' ? row.value : ''}
                onCommit={(text) =>
                  onSet(text.trim() ? { op: 'eq', value: text } : undefined)
                }
              />
            ) : (
              <QuickSummary field={field} row={row} onOpen={open} />
            );
        return (
          <div
            key={field.name}
            data-slot='data-table-quick-filter'
            className='shrink-0'
          >
            {control}
          </div>
        );
      })}
    </>
  );
}
