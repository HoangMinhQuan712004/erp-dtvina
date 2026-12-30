import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDownIcon, PlusIcon, XIcon } from 'lucide-react';
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  cloneElement,
  Fragment,
  useLayoutEffect,
} from 'react';
import { cn } from 'cn';
import { foldSearchText } from '#lib/search-text';

import { IconTile } from '#components/icon-tile';
import { ItemThumb } from '#components/item-photo';
import { useMediaQuery } from '#components/list-detail/layout';
import { keepMade, keptList, loadList } from '#hooks/picker-lists';
import { pickedFrom } from '../project/dtvina/picked-from.js';
import { CutText } from '#components/cut-text';
import { PickerNoneContext } from '#components/picker-none';
import { StatusBadge } from '#components/status-badge';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '#components/ui/sheet';
import { Spinner } from '#components/ui/spinner';

/** One choice, as `GET /api/documents/:type/options/:field` returns it. */
export interface CatalogOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
  /**
   * An account or cost centre's number (131, 3331). The list draws it in a column of its own, left of the name, as
   * accountants call these by number (docs/design/accounting-ui.md, "Tài khoản trong ô chọn").
   */
  readonly number?: string | null;
  /** An account's root (`asset`, `liability`, `equity`, `income`, `expense`): its number is coloured by it. */
  readonly rootType?: string | null;
  /** The record's parent, shown under the name while searching ("thuộc 511 Doanh thu…"), when the API names it. */
  readonly parentLabel?: string | null;
  /** An item's picture, null when it has none: the choice is drawn with its thumbnail. */
  readonly imageFileId?: string | null;
}

/**
 * The number's text colour by root type (the `--root-*` tokens of the theme). Literal class names, so Tailwind finds
 * them; a record with no root type keeps the body colour.
 */
const ROOT_COLOUR: Readonly<Record<string, string>> = {
  asset: 'text-(--root-asset-fg)',
  liability: 'text-(--root-liability-fg)',
  equity: 'text-(--root-equity-fg)',
  income: 'text-(--root-income-fg)',
  expense: 'text-(--root-expense-fg)',
};
const rootColour = (rootType?: string | null): string =>
  (rootType ? ROOT_COLOUR[rootType] : undefined) ?? 'text-foreground';

const SEARCH_DELAY_MS = 200;
/** The id of the last row, "Tạo nhóm hàng “abc”": a row of the list so the arrows and Enter reach it. */
const CREATE_ROW = '\u0000create';
export const PICKER_PHONE_QUERY = '(max-width: 639px)';

/**
 * Making the record that is not in the list yet (docs/design/catalogs.md, "Tạo ngay từ ô chọn"). The picker shows the
 * row only when the person may add that catalog.
 */
export interface CatalogCreator {
  /**
   * Makes the record called `name` (empty when nothing is typed: the maker then asks for it). Resolves to it, and the picker takes it; resolves to nothing when something else
   * (a dialog over the form) finishes the job and chooses the record itself. Rejects with an `Error` whose message is the
   * sentence to show in the list, where the typed text stays.
   */
  readonly create: (name: string) => Promise<CatalogOption | undefined>;
}

export interface CatalogPickerProps {
  /** Leaves out the creating row when absent. */
  readonly creator?: CatalogCreator;
  /** The field's accessible name, such as "Nhóm hàng". */
  readonly label: string;
  /** The target's name inside a sentence, such as "nhóm hàng". */
  readonly noun: string;
  /** The options endpoint of the field, such as `documents/item/options/itemGroup`. */
  readonly source: string;
  /** Further query parameters of every request to `source`, such as `{ exclude: id }` for a tree's parent picker. */
  readonly query?: Readonly<Record<string, string>>;
  /** The chosen record's id, or null. */
  readonly value: string | null;
  /** The chosen record, when the page already knows it (`refs.catalogs`); else it is looked up by id. */
  readonly selected?: Omit<CatalogOption, 'id'>;
  readonly onChange: (id: string | null, option?: CatalogOption) => void;
  /** The target's icon and its module's tone, for "nothing matches". */
  readonly icon: React.ComponentType<{ readonly className?: string }>;
  readonly tone: Tone;
  /** An optional field has a × that clears it. */
  readonly clearable?: boolean;
  /** How the chosen value reads in the box, where the column already says part of its name. */
  readonly nameAs?: (name: string) => string;
  /** Choices that cannot be taken, with the reason shown, such as an item another line has. */
  readonly unavailable?: (id: string) => ReactNode;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly id?: string;
  readonly describedBy?: string;
  /** No frame until hovered or focused: a cell of a line table. */
  readonly bare?: boolean;
  /** Opens as soon as it appears: a new line's item. */
  readonly defaultOpen?: boolean;
  /** Extra classes of the closed field. */
  readonly triggerClassName?: string;
  /**
   * The chosen record on at most this many lines, cut with an ellipsis and the whole text in the tooltip. A field of a form
   * is one line by default, as tall as its neighbours; a `bare` table cell wraps the name unless this says otherwise.
   */
  readonly clamp?: 1 | 2 | 3;
  readonly className?: string;
  /**
   * What the empty field says instead of "Chọn …": the value it will take when left empty ("Thừa hưởng từ nhóm hàng Cà phê:
   * 5111 Doanh thu"), in the same muted type as the placeholder.
   */
  readonly emptyText?: string;
  /** What an empty `bare` cell says instead of the short "Chọn", on one line: "Chọn mặt hàng" where the column is wide. */
  readonly placeholder?: string;
  /** The list's first line: what it is filtered by ("Doanh thu, chỉ tài khoản chi tiết"). */
  readonly filterNote?: string;
  /** Said under the count at the foot of the list ("Tài khoản nhóm không chọn được."). */
  readonly footerNote?: string;
}

interface Found {
  readonly query: string;
  readonly attempt: number;
  readonly items?: readonly CatalogOption[];
}

/** Tax levels read 10%, 8%, 5%, 0%, then the three that are not a rate: the common ones first (#191). */
function inUseOrder(
  source: string,
  items: readonly CatalogOption[],
): readonly CatalogOption[] {
  if (!/itemTaxTemplate$/iu.test(source)) return items;
  const rate = (name: string): number => {
    const found = /(\d+(?:[.,]\d+)?)\s?%/u.exec(name)?.[1];
    return found ? Number(found.replace(',', '.')) : -1;
  };
  return [...items].sort((a, b) => rate(b.name) - rate(a.name));
}

/**
 * Picks one record of a catalog (docs/design/catalogs.md, "Ô chọn danh mục"): the closed field reads "code name"; the
 * list searches on the server by code or name, ignoring accents, and offers only records in use. Typing on the closed
 * field opens it with that text already searched. Below 640px the list is a sheet from the bottom, and a touch opening
 * it focuses the sheet, so no keyboard covers it until the search box is tapped.
 */
export function CatalogPicker({
  label,
  noun,
  source: asked,
  query: extraQuery,
  value,
  selected,
  onChange,
  icon,
  tone,
  clearable = false,
  nameAs = (name) => name,
  unavailable,
  disabled = false,
  invalid = false,
  id,
  describedBy,
  bare = false,
  defaultOpen = false,
  creator,
  className,
  triggerClassName,
  // A field of a form is one line, as tall as the inputs beside it; a bare table cell shows a name whole.
  clamp = bare ? undefined : 1,
  emptyText,
  placeholder: cellText,
  filterNote,
  footerNote,
}: CatalogPickerProps): ReactElement {
  const { t } = useTranslation();
  // Project edition: dtvina, the people of a closed paper are read from its slip.
  const source = pickedFrom(asked);
  const api = useApiClient();
  const phone = useMediaQuery(PICKER_PHONE_QUERY);
  const [open, setOpen] = useState(defaultOpen);
  const [built, setBuilt] = useState(defaultOpen);
  const trigger = useRef<HTMLButtonElement>(null);
  const wanted = useRef(false);
  const [search, setSearch] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [found, setFound] = useState<Found>();
  // The option taken or looked up, so the closed field reads before and after any search.
  const [known, setKnown] = useState<CatalogOption>();
  const sheetRef = useRef<HTMLDivElement>(null);
  // Compared by content: a caller builds the object anew on every render.
  const extraKey = JSON.stringify(extraQuery ?? {});
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string>();
  // The list closes by itself when a row is chosen; while a creation may still fail it must stay open.
  const keepOpenRef = useRef(false);

  useLayoutEffect(() => {
    if (!built || !wanted.current) return;
    wanted.current = false;
    // The button was replaced: focus first, so closing the list comes back here.
    trigger.current?.focus();
    setOpen(true);
  }, [built]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const answer = (items: readonly CatalogOption[] | undefined) => {
      if (!controller.signal.aborted)
        setFound({ query: search, attempt, items });
    };
    // The first list comes at once, shared with the other boxes of the form; typing waits for a pause.
    const timer = setTimeout(
      () => {
        const request = search.trim()
          ? api
              .request<{ data: CatalogOption[] }>({
                path: source,
                query: {
                  ...(JSON.parse(extraKey) as Record<string, string>),
                  search: search.trim(),
                },
                signal: controller.signal,
              })
              .then(({ data }) => data)
          : loadList(api, source, extraKey);
        void request.then(answer, () => answer(undefined));
      },
      search ? SEARCH_DELAY_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, open, search, attempt, source, extraKey]);

  // The first list is asked for as a pointer or the focus reaches the box, not when the form opens: a record with four
  // boxes read four lists nobody opened (owner, 2026-12-26; .agents/rules/performance.md).
  const prefetch = () => {
    if (!disabled && !keptList(api, source, extraKey))
      void loadList(api, source, extraKey).catch(() => undefined);
  };
  const current =
    value === null
      ? undefined
      : selected
        ? { id: value, ...selected }
        : known?.id === value
          ? known
          : undefined;
  // A value the page cannot name, such as a field prefilled from the address: ask for it by id.
  const missing = value !== null && !current;
  useEffect(() => {
    if (!missing || value === null) return;
    const controller = new AbortController();
    void api
      .request<{ data: CatalogOption[] }>({
        path: source,
        query: {
          ...(JSON.parse(extraKey) as Record<string, string>),
          ids: value,
        },
        signal: controller.signal,
      })
      .then(
        ({ data }) => setKnown(data.find((item) => item.id === value)),
        () => undefined,
      );
    return () => controller.abort();
  }, [api, missing, value, source, extraKey]);

  const fresh =
    found !== undefined && found.query === search && found.attempt === attempt;
  const failed = fresh && !found.items;
  // Until the answer comes, the box shows rows it already has: the kept first list, or the rows of the last text typed,
  // faded and not to be taken.
  const kept =
    !fresh && open && !search ? keptList(api, source, extraKey) : undefined;
  const before =
    !fresh && open && search
      ? (found?.items ?? keptList(api, source, extraKey))
      : undefined;
  const stale = Boolean(before?.length);
  const items = inUseOrder(
    source,
    fresh ? (found.items ?? []) : (kept ?? before ?? []),
  );
  const loading = !fresh && !kept && !stale;
  const options = new Map(items.map((item) => [item.id, item]));
  // One number column for the whole list, so the names line up.
  const numbered = items.some((item) => item.number);

  const typedName = search.trim();
  // A name already in the list is chosen, not created again: same letters without accents or case.
  const sameName =
    typedName !== '' &&
    items.some(
      (item) => foldSearchText(item.name.trim()) === foldSearchText(typedName),
    );
  // "Tạo “chữ đã gõ”" is offered only once something is typed: a record made from nothing has no name to start from
  // (docs/design/accounting-ui.md, "Làm lại 4", "Tạo nhanh"). A catalog with no record at all is the exception: there is nothing to
  // type for, and the first customer of a new company would otherwise be a dead end (owner 2026-12-22).
  const canCreate =
    Boolean(creator) &&
    !disabled &&
    (fresh || kept !== undefined) &&
    !failed &&
    !sameName &&
    (typedName !== '' || items.length === 0);

  // A phone's list of choices is a bottom sheet; while it is open the line-details sheet under it is hidden (styles.css), so
  // two sheets are never stacked ("không hộp trên hộp").
  useEffect(() => {
    if (!phone || !open) return undefined;
    const root = document.documentElement;
    root.setAttribute('data-phone-picker', '');
    return () => root.removeAttribute('data-phone-picker');
  }, [phone, open]);

  const change = (next: boolean) => {
    if (!next && keepOpenRef.current) return;
    setOpen(next);
    if (!next) {
      setSearch('');
      setFound(undefined);
      setCreateError(undefined);
    }
  };
  const make = async () => {
    if (!creator || creating) return;
    keepOpenRef.current = true;
    setCreating(true);
    setCreateError(undefined);
    try {
      const made = await creator.create(typedName);
      keepOpenRef.current = false;
      setCreating(false);
      if (made) {
        keepMade(api, source, extraKey, made);
        setKnown(made);
        onChange(made.id, made);
      }
      change(false);
    } catch (error) {
      keepOpenRef.current = false;
      setCreating(false);
      setCreateError(
        error instanceof Error && error.message
          ? error.message
          : t('catalogs.picker.createFailed', { noun }),
      );
    }
  };
  const take = (next: string | null) => {
    if (next === CREATE_ROW) {
      void make();
      return;
    }
    const option = next === null ? undefined : options.get(next);
    if (option) setKnown(option);
    onChange(next, option);
  };

  const text = current?.number
    ? `${current.number} ${nameAs(current.name)}`
    : current && nameAs(current.name);
  // A cell of a table is too narrow for "Chọn điều khoản thanh toán": it says "Chọn" unless the cell gives its own text.
  const placeholder =
    emptyText ??
    (bare
      ? (cellText ?? t('catalogs.common.choosePlaceholder'))
      : (cellText ?? t('catalogs.picker.placeholder', { noun })));
  const noneLabel = useContext(PickerNoneContext);
  const byList = phone && noneLabel !== undefined;
  const hasClear = clearable && value !== null && !disabled && !byList;
  // The number and the name are two columns of a grid aligned on the first line: when the name takes a second line,
  // the number stays beside its first one (docs/design/accounting-ui.md, "Ô chọn liên kết"). A name is never cut.
  const shown = current ? (
    <span
      className={cn(
        'grid min-w-0 flex-1 items-start gap-x-2 text-left',
        current.number
          ? 'grid-cols-[auto_minmax(0,1fr)]'
          : 'grid-cols-[minmax(0,1fr)]',
      )}
      title={clamp === 1 || clamp === 2 ? undefined : text}
    >
      {current.number ? (
        <span
          data-slot='picker-number'
          className={cn(
            'min-w-[4.2ch] font-semibold tabular-nums',
            rootColour(current.rootType),
          )}
        >
          {current.number}
        </span>
      ) : null}
      {clamp === 1 || clamp === 2 ? (
        // A cut name is whole in a tooltip that also opens under a finger (`CutText`), not in a `title` that never does (rule 22).
        <CutText
          text={text ?? current.name}
          lines={clamp}
          className='wrap-anywhere in-data-[layout=card]:line-clamp-none in-data-[layout=card]:whitespace-normal'
        >
          {nameAs(current.name)}
          {!current.active ? (
            <StatusBadge tone='neutral' size='sm' className='ml-2 align-middle'>
              {t('catalogs.common.inactive')}
            </StatusBadge>
          ) : null}
        </CutText>
      ) : (
        <span
          className={cn(
            'min-w-0',
            clamp === 3
              ? 'line-clamp-3 wrap-anywhere in-data-[layout=card]:line-clamp-none'
              : 'wrap-anywhere',
          )}
        >
          {nameAs(current.name)}
          {!current.active ? (
            <StatusBadge tone='neutral' size='sm' className='ml-2 align-middle'>
              {t('catalogs.common.inactive')}
            </StatusBadge>
          ) : null}
        </span>
      )}
    </span>
  ) : emptyText ? (
    <span className='min-w-0 flex-1 text-left break-words text-muted-foreground'>
      {value === null ? placeholder : '…'}
    </span>
  ) : (
    // A placeholder stays on ONE line so the box is the inputs' 32px (rule 23); a long one is cut with `CutText`, whole in its
    // tooltip (rule 22), rather than taking a second line that made the box 50px.
    <CutText
      text={value === null ? placeholder : '…'}
      lines={1}
      className='min-w-0 flex-1 text-left text-muted-foreground'
    />
  );

  const triggerProps = {
    id,
    'aria-label': label,
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
    'data-slot': 'catalog-picker',
    'data-picker-button': true,
    disabled,
    onPointerEnter: prefetch,
    onPointerDown: prefetch,
    onFocus: prefetch,
    onKeyDown: (event: KeyboardEvent) => {
      // Delete on the closed field takes the value away, as the × does.
      if (!open && hasClear && event.key === 'Delete') {
        event.preventDefault();
        onChange(null);
        return;
      }
      // A character typed on the closed field opens it with that character already searched.
      if (
        open ||
        event.key.length !== 1 ||
        event.key === ' ' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      setSearch(event.key);
      setOpen(true);
    },
  } as const;
  // Until it is first asked for, the box is its button alone: a form holds dozens of these, and building the list's
  // machinery for each was most of the form (.agents/rules/performance.md). A press or a typed letter builds it and
  // opens it in the same touch.
  const build = (): void => {
    wanted.current = true;
    setBuilt(true);
  };
  const triggerButton = (
    <Button
      ref={trigger}
      type='button'
      variant='outline'
      // ui-audit: a bare box in a line table grows with the name it shows.
      data-bare={bare || undefined}
      className={cn(
        // The box grows with the chosen value (h-auto) instead of cutting it with an ellipsis. One line is exactly the 32px
        // (44px touch) of the inputs beside it (py-1 / py-2.5 + a 20px line + the border stay under the minimum).
        // The arrow, and the × when there is one, sit inside the box at its right edge: the text leaves room for them.
        '[&>svg]:absolute [&>svg]:top-2 [&>svg]:right-2.5 pointer-coarse:[&>svg]:top-3.5 relative h-auto min-h-8 w-full min-w-0 flex-1 justify-between py-1 pr-9 font-normal whitespace-normal pointer-coarse:min-h-11 pointer-coarse:py-2.5',
        // The same line as the inputs and selects beside it in a form (the outline button's own is fainter).
        !bare && 'border-input',
        hasClear && 'pr-[3.75rem] pointer-coarse:pr-[4.5rem]',
        clamp === 1 && 'whitespace-nowrap',
        // A chosen value of a bare cell reads as text, so it keeps only 24px at its right edge: the arrow and the × show on hover
        // or focus and lie over the end of the text then. Reserving 60px for icons nobody sees wrapped "[smoke] Mặt hàng" in a
        // 13rem column (owner 2026-12-06, the line panel open).
        bare && current && !hasClear && 'pr-6 pointer-coarse:pr-6',
        // A chosen value of a bare cell reads as text: its arrow shows only on hover or focus (always faint under a finger).
        bare &&
          current &&
          '[&>svg]:opacity-0 hover:[&>svg]:opacity-100 focus-visible:[&>svg]:opacity-100 pointer-coarse:[&>svg]:opacity-60',
        bare &&
          'border-transparent bg-transparent hover:border-input focus-visible:border-ring aria-invalid:border-destructive',
        emptyText && !current && 'min-h-8',
        triggerClassName,
      )}
    />
  );

  const status = loading ? (
    <p className='flex items-center justify-center gap-2 px-3 py-4 text-sm text-muted-foreground'>
      <Spinner />
      {t('catalogs.picker.searching')}
    </p>
  ) : failed ? (
    <div
      role='alert'
      className='flex flex-wrap items-center justify-center gap-1 px-3 py-3 text-sm text-muted-foreground'
    >
      {t('catalogs.picker.failed')}
      <Button
        type='button'
        variant='link'
        size='sm'
        className='pointer-coarse:min-h-11'
        onClick={() => setAttempt((count) => count + 1)}
      >
        {t('catalogs.common.retry')}
      </Button>
    </div>
  ) : items.length === 0 ? (
    <p className='flex items-center justify-center gap-2 px-3 py-4 text-sm text-muted-foreground'>
      <IconTile icon={icon} tone={tone} size={24} />
      <span className='min-w-0 break-words'>
        {search.trim()
          ? t('catalogs.picker.noMatch', { noun, q: search.trim() })
          : t('catalogs.picker.none', { noun })}
      </span>
    </p>
  ) : null;

  const list = (
    <>
      <ComboboxInput
        aria-label={t('catalogs.picker.search')}
        placeholder={t('catalogs.picker.search')}
        showTrigger={false}
        className='pointer-coarse:h-11'
      />
      {/* Base UI lets Esc close the dialog around the list when it has no choice and no `ComboboxEmpty`. */}
      <ComboboxEmpty className='block p-0 group-data-empty/combobox-content:block'>
        {status}
      </ComboboxEmpty>
      {/* With the creating row the list is never empty, so the "nothing matches" line is drawn here instead. */}
      {canCreate ? status : null}
      {createError ? (
        <p
          role='alert'
          className='px-3 py-2 text-sm break-words text-destructive'
        >
          {createError}
        </p>
      ) : null}
      {filterNote ? (
        <p
          data-slot='picker-filter-note'
          className='px-2 pt-1 text-xs break-words text-muted-foreground'
        >
          {filterNote}
        </p>
      ) : null}
      {byList && clearable && value !== null ? (
        <Button
          type='button'
          variant='ghost'
          data-slot='picker-none'
          className='min-h-11 justify-start px-3 font-normal text-muted-foreground'
          onClick={() => {
            onChange(null);
            setOpen(false);
          }}
        >
          {noneLabel}
        </Button>
      ) : null}
      <ComboboxList className={phone ? 'max-h-[60dvh]' : 'max-h-80'}>
        {(item: string) => {
          if (item === CREATE_ROW)
            return (
              <ComboboxItem
                key={item}
                value={item}
                disabled={creating}
                data-create=''
                className='min-h-9 pointer-coarse:min-h-11'
              >
                {creating ? <Spinner /> : <PlusIcon aria-hidden />}
                <span className='min-w-0 break-words'>
                  {creating
                    ? t('catalogs.picker.creating', { noun })
                    : typedName
                      ? t('catalogs.picker.create', { noun, q: typedName })
                      : t('catalogs.picker.createBlank', { noun })}
                </span>
              </ComboboxItem>
            );
          const option = options.get(item);
          if (!option) return null;
          const reason =
            option.id === value ? undefined : unavailable?.(option.id);
          const line = option.number
            ? `${option.number} ${option.name}`
            : option.name;
          return (
            <ComboboxItem
              key={item}
              value={item}
              disabled={stale || Boolean(reason)}
              title={line}
              className={cn(
                // Beside a picture the name stands in the middle of it (chủ dự án, 24/12).
                option.imageFileId !== undefined
                  ? 'items-center'
                  : 'items-start',
                'pointer-coarse:min-h-11',
                phone && 'min-h-11',
              )}
            >
              {option.imageFileId !== undefined ? (
                <ItemThumb itemId={option.id} fileId={option.imageFileId} />
              ) : null}
              <span
                className={cn(
                  'grid w-full min-w-0 items-start gap-x-2',
                  numbered
                    ? 'grid-cols-[auto_minmax(0,1fr)]'
                    : 'grid-cols-[minmax(0,1fr)]',
                )}
              >
                {numbered ? (
                  <span
                    className={cn(
                      'min-w-[5ch] font-semibold tabular-nums',
                      rootColour(option.rootType),
                    )}
                    data-slot='picker-number'
                  >
                    {option.number}
                  </span>
                ) : null}
                <span className='flex min-w-0 flex-col'>
                  <span className='min-w-0 break-words'>{option.name}</span>
                  {search.trim() && option.parentLabel ? (
                    <span className='text-xs break-words text-muted-foreground'>
                      {t('catalogs.picker.parent', {
                        parent: option.parentLabel,
                      })}
                    </span>
                  ) : null}
                  {reason ? (
                    <span className='text-xs break-words text-muted-foreground'>
                      {reason}
                    </span>
                  ) : null}
                </span>
              </span>
            </ComboboxItem>
          );
        }}
      </ComboboxList>
      {/* No count of the list ("15 nhóm hàng"): a number nobody asked for (`table.md`, "không ghi N mục"). */}
      {!loading && !failed && items.length > 0 && footerNote ? (
        <p
          data-slot='picker-footer'
          className='px-2 pb-1 text-xs break-words text-muted-foreground'
        >
          {footerNote}
        </p>
      ) : null}
    </>
  );

  // A sibling of the open button, not inside it (a button holds no button), laid over the box's right edge.
  const clear = hasClear ? (
    <button
      type='button'
      data-slot='picker-clear'
      // Under a finger the button is 44px square and the visible chip inside it stays 28px.
      className='group/clear absolute top-1 right-7.5 z-10 flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:top-0 pointer-coarse:right-6 pointer-coarse:size-11 pointer-coarse:hover:bg-transparent'
      aria-label={t('catalogs.picker.clear', { noun })}
      title={t('catalogs.picker.clear', { noun })}
      onClick={() => onChange(null)}
    >
      <span className='flex size-full items-center justify-center rounded-sm pointer-coarse:size-7 pointer-coarse:group-hover/clear:bg-muted'>
        <XIcon aria-hidden className='size-3.5 pointer-coarse:size-4' />
      </span>
    </button>
  ) : null;
  const chevron = (
    <ChevronDownIcon
      aria-hidden
      className='pointer-events-none size-4 text-muted-foreground'
    />
  );

  const rootProps = {
    items: [
      ...items.map((item) => item.id),
      ...(canCreate ? [CREATE_ROW] : []),
    ],
    filter: null,
    autoHighlight: true,
    itemToStringLabel: (item: string) => {
      const option = options.get(item) ?? current;
      return option ? option.name : item;
    },
    value,
    disabled,
    inputValue: search,
    onInputValueChange: (next: string, details: { reason: string }) => {
      // The list's own bookkeeping (a choice, a closing) must not become a search.
      if (details.reason === 'input-change' || details.reason === 'input-clear')
        setSearch(next);
    },
    onValueChange: (next: string | null) => take(next),
  } as const;

  return (
    <div className={cn('relative flex min-w-0 items-center', className)}>
      {!built ? (
        // oxlint-disable-next-line react/no-clone-element -- the caller's own button stands in until the list is built
        cloneElement(triggerButton, {
          ...triggerProps,
          role: 'combobox',
          tabIndex: 0,
          'aria-expanded': false,
          'aria-haspopup': 'dialog',
          'data-placeholder': value === null ? '' : undefined,
          'data-list-empty': '',
          className: phone
            ? (triggerButton.props as { className?: string }).className
            : cn(
                "[&_svg:not([class*='size-'])]:size-4",
                (triggerButton.props as { className?: string }).className,
              ),
          onClick: build,
          onKeyDown: (event: KeyboardEvent) => {
            if (hasClear && event.key === 'Delete') {
              event.preventDefault();
              onChange(null);
              return;
            }
            const letter =
              event.key.length === 1 &&
              event.key !== ' ' &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.altKey;
            if (!letter && event.key !== 'ArrowDown' && event.key !== 'ArrowUp')
              return;
            event.preventDefault();
            if (letter) setSearch(event.key);
            build();
          },
          children: [
            <Fragment key='shown'>{shown}</Fragment>,
            <Fragment key='chevron'>{chevron}</Fragment>,
          ],
        } as never)
      ) : phone ? (
        <Sheet open={open} onOpenChange={change}>
          {/* The combobox role keeps the field's neutral frame: the theme draws other labelled outline buttons blue. */}
          <SheetTrigger
            render={triggerButton}
            {...triggerProps}
            role='combobox'
            aria-expanded={open}
          >
            {shown}
            {chevron}
          </SheetTrigger>
          <SheetContent
            ref={sheetRef}
            side='bottom'
            showCloseButton={false}
            className='max-h-[85dvh] gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)]'
            // A touch focuses the sheet itself, so no keyboard jumps over a list not read yet.
            initialFocus={(openType) =>
              openType === 'keyboard' ? true : sheetRef.current
            }
          >
            <span
              aria-hidden
              className='mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/30'
            />
            <SheetTitle className='px-4 pt-2 pb-1'>{label}</SheetTitle>
            <Combobox
              {...rootProps}
              inline
              open
              onValueChange={(next: string | null) => {
                take(next);
                // Creating ends the list itself, once the record exists.
                if (next !== CREATE_ROW) change(false);
              }}
            >
              <div className='flex min-h-0 flex-col gap-1 px-2 pb-2'>
                {list}
              </div>
            </Combobox>
          </SheetContent>
        </Sheet>
      ) : (
        <Combobox {...rootProps} open={open} onOpenChange={change}>
          <ComboboxTrigger {...triggerProps} render={triggerButton}>
            {shown}
          </ComboboxTrigger>
          {/* components.md, rule 1: at least 320px, never wider than the screen. */}
          <ComboboxContent className='w-[min(22rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] min-w-[max(var(--anchor-width),min(20rem,calc(100vw-2rem)))]'>
            {list}
          </ComboboxContent>
        </Combobox>
      )}
      {clear}
    </div>
  );
}
