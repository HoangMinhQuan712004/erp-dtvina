import { cssZoom } from '#lib/css-zoom';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { ChoiceCombobox } from '#components/choice-combobox';
import { CutText } from '#components/cut-text';
import { TouchSwitch } from '#components/touch-switch';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';

import {
  fitsSegments,
  SELECT_UP_TO,
  yesNoOf,
  type ChoiceFieldOption,
} from './choice-rules.js';
import { formatAmount } from './form-model.js';
import { MoneyInput, type ControlProps } from './money-input.js';

/** What a number is counted in, beside the box: a share, money, days or months. */
export type Unit = 'percent' | 'money' | 'days' | 'months';

type NumberProps = ControlProps & {
  readonly label?: string;
  readonly placeholder?: string;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  readonly suffixClassName?: string;
  readonly readOnly?: boolean;
};

/** A whole number of days or months. */
export function CountInput({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  autoFocus,
  label,
  placeholder,
  onKeyDown,
  suffixClassName,
  readOnly,
  unit = 'days',
}: NumberProps & { readonly unit?: 'days' | 'months' }): ReactElement {
  const { t } = useTranslation();
  return (
    <InputGroup className='pointer-coarse:h-11'>
      <InputGroupInput
        id={id}
        aria-label={label}
        placeholder={placeholder}
        autoFocus={autoFocus}
        inputMode='numeric'
        autoComplete='off'
        readOnly={readOnly}
        className={cn('text-right tabular-nums', readOnly && 'bg-muted/60')}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        onKeyDown={onKeyDown}
        onChange={(event) => onChange(event.target.value)}
      />
      <InputGroupAddon
        align='inline-end'
        className={cn('font-normal', suffixClassName)}
      >
        {t(
          unit === 'months' ? 'catalogs.common.months' : 'catalogs.common.days',
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A whole number of days. */
export function DaysInput(props: ControlProps): ReactElement {
  return <CountInput {...props} unit='days' />;
}

/**
 * A percentage: typed with a comma or a point, kept as "12.5", shown in the language's own way once the person leaves it.
 */
export function PercentInput({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  autoFocus,
  label,
  placeholder,
  onKeyDown,
  suffixClassName,
  readOnly,
}: NumberProps): ReactElement {
  const { i18n } = useTranslation();
  const [typed, setTyped] = useState<string>();
  const shown = formatAmount(value, i18n.language);
  return (
    <InputGroup className='pointer-coarse:h-11'>
      <InputGroupInput
        id={id}
        aria-label={label}
        placeholder={placeholder}
        autoFocus={autoFocus}
        inputMode='decimal'
        autoComplete='off'
        readOnly={readOnly}
        className={cn('text-right tabular-nums', readOnly && 'bg-muted/60')}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={typed ?? shown}
        onFocus={() => setTyped(shown)}
        onBlur={() => setTyped(undefined)}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setTyped(event.target.value);
          onChange(event.target.value.replace(/\s/gu, '').replace(',', '.'));
        }}
      />
      <InputGroupAddon
        align='inline-end'
        className={cn('font-normal', suffixClassName)}
      >
        %
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A number in the unit it is counted in. */
export function UnitInput({
  unit,
  ...props
}: NumberProps & { readonly unit: Unit }): ReactElement {
  if (unit === 'percent') return <PercentInput {...props} />;
  if (unit === 'money') return <MoneyInput {...props} />;
  return <CountInput {...props} unit={unit} />;
}

/** A yes/no switch with its answer written beside it; the value is the text "true" or "false". */
export function YesNoField({
  id,
  label,
  value,
  onChange,
  describedBy,
  disabled,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly describedBy?: string;
  readonly disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const on = value === 'true';
  return (
    <TouchSwitch
      id={id}
      ariaLabel={label}
      describedBy={describedBy}
      disabled={disabled}
      checked={on}
      onCheckedChange={(next) => onChange(next ? 'true' : 'false')}
      label={t(on ? 'dataTable.filter.yes' : 'dataTable.filter.no')}
    />
  );
}

/**
 * Two or three short labels as joined buttons. It measures itself: if the buttons do not fit the room they are given they
 * give way to a select, so a label is never cut off.
 */
function Segments({
  id,
  label,
  value,
  options,
  onChange,
  invalid,
  disabled,
  fallback,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly ChoiceFieldOption[];
  readonly onChange: (value: string) => void;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly fallback: ReactElement;
}): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const neededRef = useRef(0);
  const [crowded, setCrowded] = useState(false);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const group = root.firstElementChild as HTMLElement | null;
      // The buttons' own width is kept while a select stands in for them, so the buttons can come back when there is room.
      if (group?.getAttribute('data-slot') === 'toggle-group')
        neededRef.current =
          group.getBoundingClientRect().width / cssZoom(group);
      setCrowded(neededRef.current > root.clientWidth + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [options]);
  return (
    <div
      ref={rootRef}
      id={id}
      data-slot='choice-field'
      data-invalid={invalid || undefined}
      data-crowded={crowded || undefined}
      className='min-w-0'
    >
      {crowded ? (
        fallback
      ) : (
        <ToggleGroup
          aria-label={label}
          spacing={0}
          variant='outline'
          disabled={disabled}
          value={[value]}
          onValueChange={(next) => {
            const picked = next[0] as string | undefined;
            if (picked !== undefined) onChange(picked);
          }}
          className='w-max max-w-none'
        >
          {options.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              className='h-8 gap-1.5 rounded-none px-3 font-normal whitespace-nowrap data-pressed:bg-accent data-pressed:text-accent-foreground pointer-coarse:min-h-11 pointer-coarse:min-w-11'
            >
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </div>
  );
}

/**
 * A fixed choice, by how many values it has and how long they read (docs/design/accounting-ui.md and components.md, "Ô chọn
 * cố định"):
 *
 * - "No" and "Yes": a switch;
 * - two or three short labels: joined buttons, which give way to a select if they would be cut;
 * - up to eight: a select that opens below the box, never over it;
 * - more: a search box over the values, which opens below the box.
 *
 * `compact` is a cell of a line table: no joined buttons, whose room is not there.
 */
export function ChoiceField({
  id,
  label,
  value,
  options,
  onChange,
  invalid,
  describedBy,
  disabled,
  compact,
  clearable,
  placeholder,
  className,
  search = false,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly ChoiceFieldOption[];
  readonly onChange: (value: string) => void;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly disabled?: boolean;
  readonly compact?: boolean;
  readonly clearable?: boolean;
  readonly placeholder?: string;
  readonly className?: string;
  /** The choices come from records: a search box, however few. */
  readonly search?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const binary = yesNoOf(options);
  if (binary)
    return (
      <TouchSwitch
        id={id}
        ariaLabel={label}
        describedBy={describedBy}
        disabled={disabled}
        checked={value === binary.on}
        onCheckedChange={(next) => onChange(next ? binary.on : binary.off)}
        label={t(
          value === binary.on ? 'dataTable.filter.yes' : 'dataTable.filter.no',
        )}
      />
    );
  if (search || options.length > SELECT_UP_TO)
    return (
      <ChoiceCombobox
        id={id}
        label={label}
        value={value}
        options={options}
        className={cn('pointer-coarse:min-h-11', className)}
        placeholder={placeholder ?? t('catalogs.common.choosePlaceholder')}
        searchLabel={t('catalogs.common.chooseSearch', { field: label })}
        clearLabel={t('catalogs.tree.chooseClear', { field: label })}
        empty={(query) =>
          query
            ? t('catalogs.common.chooseNone', { q: query })
            : t('catalogs.common.chooseEmpty')
        }
        invalid={invalid}
        describedBy={describedBy}
        clearable={clearable}
        disabled={disabled}
        onChange={onChange}
      />
    );
  const select = (
    <Select
      value={value || null}
      items={options}
      disabled={disabled}
      onValueChange={(next) => onChange(String(next ?? ''))}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn('w-full pointer-coarse:min-h-11', className)}
      >
        <SelectValue
          placeholder={placeholder ?? t('catalogs.common.choosePlaceholder')}
        >
          {/* A label wider than the box is cut with an ellipsis and read whole in a tooltip that also opens under a finger
              (rule 22; UI audit wave5a: "Nhận (từ khách hàng)" in a band cell). */}
          {(chosen: unknown) => {
            const shown = options.find(
              (option) => option.value === chosen,
            )?.label;
            // A function child replaces the placeholder, so an empty box says it itself.
            return shown ? (
              <CutText text={shown} lines={1}>
                {shown}
              </CutText>
            ) : (
              (placeholder ?? t('catalogs.common.choosePlaceholder'))
            );
          }}
        </SelectValue>
      </SelectTrigger>
      {/* Opens below the box: the list that covers the box it came from hides what was chosen. */}
      <SelectContent
        alignItemWithTrigger={false}
        className='w-auto min-w-(--anchor-width) max-w-[min(24rem,var(--available-width))]'
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className='pointer-coarse:min-h-11'
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  if (!compact && fitsSegments(options))
    return (
      <Segments
        id={id}
        label={label}
        value={value}
        options={options}
        onChange={onChange}
        invalid={invalid}
        disabled={disabled}
        fallback={select}
      />
    );
  return select;
}
