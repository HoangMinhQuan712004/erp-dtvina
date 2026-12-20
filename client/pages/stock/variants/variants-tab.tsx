import { useTranslation } from '@nocobase/i18n/client';
import { Check, ChevronRight, Info, Layers, Lightbulb, Plus } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { EmptyState } from '#components/empty-state';
import type { RecordPageContextValue } from '#components/record-page/context';
import { FormDialog, OverlayFooter, OverlayHeader } from '#components/overlay';
import { TileLead } from '#components/overlay/overlay-header';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { announceDataChange } from '#hooks/use-data-changes';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { REQUEST_KEY, REQUEST_PATH } from '../../purchasing/request/model.js';
import { numberText, isRefusal, useStockWrite } from '../data.js';
import { CreateOneVariantDialog } from './single-variant-dialog.js';
import {
  useVariantCodes,
  useVariantGrid,
  type GridAttribute,
  type GridVariant,
  type VariantGrid,
} from './use-variant-grid.js';

/**
 * The "Biến thể" tab of an item template (docs/design/kho-ui-k57.md, mục 6; mock bien-the.html `?s=mau`, `tao-nhieu`, `tao-qua`, `tao-trung`):
 * the variants as a grid of the first attribute against the second (a list when there are more than two), a cell not made yet reads
 * "Chưa tạo" with a link that makes it, and "Tạo biến thể" picks values for each attribute and makes every combination that does
 * not exist. A variant's code comes from the numbering page like any item's. The server makes at most 50 combinations in one call
 * and 500 in all; this tab sends them in calls of 50.
 */
const MAX_COMBINATIONS = 500;
const REPORT_PATH = '/stock/item-variants';

type Combination = Readonly<Record<string, string>>;

const keyOf = (combination: Combination): string =>
  Object.entries(combination)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([attribute, value]) => `${attribute}=${value}`)
    .join('|');

/** Every combination of the chosen values, one value of each attribute. */
function combinationsOf(
  attributes: readonly GridAttribute[],
  chosen: Readonly<Record<string, readonly string[]>>,
): Combination[] {
  let out: Combination[] = [{}];
  for (const attribute of attributes) {
    const values = chosen[attribute.id] ?? [];
    if (values.length === 0) return [];
    out = out.flatMap((base) =>
      values.map((value) => ({ ...base, [attribute.id]: value })),
    );
  }
  return out;
}

const ITEM_PATH = '/stock/items';

function Chip({
  on,
  onClick,
  children,
  abbr,
}: {
  readonly on: boolean;
  readonly onClick: () => void;
  readonly children: string;
  /** The short form of the value (its code part). */
  readonly abbr?: string;
}): ReactElement {
  return (
    <button
      type='button'
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm pointer-coarse:min-h-11',
        on
          ? 'border-primary bg-primary/10 font-medium text-primary'
          : 'bg-card text-foreground hover:bg-muted',
      )}
    >
      {on ? <Check aria-hidden className='size-3.5' /> : null}
      {children}
      {abbr && abbr !== children ? (
        <span className='font-normal text-muted-foreground'>{abbr}</span>
      ) : null}
    </button>
  );
}

export function CreateVariantsDialog({
  grid,
  presets,
  onClose,
  onQueued,
}: {
  /** Ten or more new variants are made by a job: the answer says how many, and the tab waits for them (mock bien-the.html "tao-nhieu"). */
  readonly onQueued?: (count: number) => void;
  readonly grid: VariantGrid;
  /** The values to start with: the cell the person pressed "Tạo" on. */
  readonly presets?: Readonly<Record<string, readonly string[]>>;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const write = useStockWrite();
  const [chosen, setChosen] = useState<Record<string, readonly string[]>>(
    () => ({ ...presets }),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const made = useMemo(
    () => new Set(grid.variants.map((variant) => keyOf(variant.attributes))),
    [grid.variants],
  );
  const combinations = useMemo(
    () => combinationsOf(grid.attributes, chosen),
    [grid.attributes, chosen],
  );
  const fresh = combinations.filter(
    (combination) => !made.has(keyOf(combination)),
  );
  const existing = combinations.length - fresh.length;
  const room = MAX_COMBINATIONS - grid.variants.length;
  const tooMany = fresh.length > room;
  // Mock bien-the.html "tao-nhieu": the codes the new variants take, read from the numbering page without using a number.
  const codes =
    useVariantCodes(
      String(grid.template.id),
      Math.min(fresh.length, 12),
      fresh.length > 0 && !tooMany,
    ).data?.data.codes ?? [];
  const toggle = (attribute: string, value: string): void =>
    setChosen((current) => {
      const now = current[attribute] ?? [];
      return {
        ...current,
        [attribute]: now.includes(value)
          ? now.filter((one) => one !== value)
          : [...now, value],
      };
    });
  const submit = async (): Promise<void> => {
    setBusy(true);
    setFailure('');
    try {
      const answer = await write<{ queued?: boolean; count?: number }>(
        'POST',
        `stock/variants/${encodeURIComponent(grid.template.id)}`,
        { combinations: fresh },
        ['stock/variants', 'documents/item'],
      );
      announceDataChange({ scopes: ['stock/variants', 'documents/item'] });
      if (answer?.queued) onQueued?.(answer.count ?? fresh.length);
      onClose();
    } catch (error) {
      setFailure(
        isRefusal(error) ? error.message : t('k57.variants.createFailed'),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      busy={busy}
      header={
        <OverlayHeader
          lead={<TileLead icon={Layers} tone='teal' />}
          eyebrow={grid.template.name}
          title={t('k57.variants.createTitle')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('k57.variants.createCount', { count: fresh.length }),
            onClick: () => void submit(),
            busy,
            disabled: fresh.length === 0 || tooMany,
          }}
        />
      }
    >
      <div className='flex flex-col gap-4'>
        <p className='text-sm text-muted-foreground'>
          {t('k57.variants.manyIntro')}
        </p>
        {grid.attributes.map((attribute) => (
          <section key={attribute.id} className='flex flex-col gap-2'>
            <h3 className='flex items-baseline gap-2 text-sm font-semibold'>
              {attribute.name}
              {attribute.numeric ? (
                <span className='font-normal text-muted-foreground'>
                  {t('k57.variants.numericHint', {
                    step: attribute.increment ?? 1,
                  })}
                </span>
              ) : null}
            </h3>
            <div className='flex flex-wrap gap-1.5'>
              {attribute.values.length === 0 ? (
                <p className='text-sm text-muted-foreground'>
                  {t('k57.variants.noValues')}
                </p>
              ) : (
                attribute.values.map((value) => (
                  <Chip
                    key={value.value}
                    on={(chosen[attribute.id] ?? []).includes(value.value)}
                    onClick={() => toggle(attribute.id, value.value)}
                    abbr={value.abbr}
                  >
                    {value.value}
                  </Chip>
                ))
              )}
            </div>
          </section>
        ))}
        {tooMany ? (
          <Alert variant='destructive' data-slot='variants-over-limit'>
            <AlertDescription>
              <span className='font-medium'>
                {t('k57.variants.overLimit', {
                  formula: grid.attributes
                    .map((attribute) => (chosen[attribute.id] ?? []).length)
                    .join(' x '),
                  count: combinations.length,
                  max: MAX_COMBINATIONS,
                })}
              </span>{' '}
              {t('k57.variants.overLimitHint')}
            </AlertDescription>
          </Alert>
        ) : null}
        <p className='text-sm' data-slot='variants-preview'>
          {tooMany ? null : fresh.length === 0 && combinations.length > 0 ? (
            t('k57.variants.allExist')
          ) : (
            <>
              <b>{t('k57.variants.previewNew', { count: fresh.length })}</b>
              {', '}
              {t('k57.variants.previewSkipped', { count: existing })}
            </>
          )}
        </p>
        {codes.length ? (
          <div className='flex flex-col gap-1.5' data-slot='variants-codes'>
            <div className='flex flex-wrap gap-1.5'>
              {codes.map((code) => (
                <span
                  key={code}
                  className='rounded-md bg-primary/8 px-2 py-0.5 text-13 font-medium text-primary tabular-nums'
                >
                  {code}
                </span>
              ))}
              {fresh.length > codes.length ? (
                <span className='px-1 py-0.5 text-13 text-muted-foreground'>
                  {t('k57.variants.codesMore', {
                    count: fresh.length - codes.length,
                  })}
                </span>
              ) : null}
            </div>
            <p className='text-xs text-muted-foreground'>
              {t('k57.variants.codesNote')}
            </p>
          </div>
        ) : null}
        <p className='text-xs text-muted-foreground'>
          {t('k57.variants.copyNote')}
        </p>
        {failure ? (
          <Alert variant='destructive'>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </FormDialog>
  );
}

function Cell({
  variant,
  onMake,
  unit,
  language,
}: {
  readonly variant: GridVariant | undefined;
  readonly onMake: () => void;
  readonly unit: string;
  readonly language: string;
}): ReactElement {
  const { t } = useTranslation();
  if (!variant)
    return (
      <div className='flex flex-col items-center gap-0.5 text-center'>
        <span className='text-sm text-muted-foreground'>
          {t('k57.variants.notMade')}
        </span>
        <button
          type='button'
          onClick={onMake}
          className='inline-flex min-h-6 items-center gap-1 text-xs text-primary hover:underline pointer-coarse:min-h-11'
        >
          <Plus aria-hidden className='size-3' />
          {t('k57.variants.makeThis')}
        </button>
      </div>
    );
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-0.5 text-center tabular-nums',
        !variant.active && 'text-muted-foreground',
      )}
    >
      <Link
        to={`${ITEM_PATH}/${variant.id}`}
        className='text-sm font-semibold text-primary hover:underline'
      >
        {variant.code ?? variant.name}
      </Link>
      <span className='text-xs'>
        {numberText(variant.stockQty, language, 3)} {unit}
      </span>
      <span className='text-xs text-muted-foreground'>
        {t('k57.variants.issued30', {
          qty: numberText(variant.issuedQty, language, 3),
        })}
      </span>
    </div>
  );
}

function VariantGridTable({
  grid,
  onMake,
}: {
  readonly grid: VariantGrid;
  readonly onMake: (preset: Record<string, readonly string[]>) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const unit = grid.template.stockUomName ?? '';
  const [rowAttribute, columnAttribute] = grid.attributes;
  const find = (combination: Combination): GridVariant | undefined => {
    const key = keyOf(combination);
    return grid.variants.find((variant) => keyOf(variant.attributes) === key);
  };
  if (grid.attributes.length === 2 && rowAttribute && columnAttribute)
    return (
      <div className='overflow-x-auto rounded-xl border'>
        <Table data-column-lines>
          <TableHeader>
            <TableRow>
              <TableHead>
                {rowAttribute.name} / {columnAttribute.name}
              </TableHead>
              {columnAttribute.values.map((column) => (
                <TableHead key={column.value} className='text-center'>
                  {column.value}{' '}
                  <span className='font-normal text-muted-foreground'>
                    {column.abbr}
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rowAttribute.values.map((row) => (
              <TableRow key={row.value}>
                <TableCell className='font-medium'>{row.value}</TableCell>
                {columnAttribute.values.map((column) => {
                  const combination = {
                    [rowAttribute.id]: row.value,
                    [columnAttribute.id]: column.value,
                  };
                  return (
                    <TableCell key={column.value} className='text-center'>
                      <Cell
                        variant={find(combination)}
                        unit={unit}
                        language={i18n.language}
                        onMake={() =>
                          onMake({
                            [rowAttribute.id]: [row.value],
                            [columnAttribute.id]: [column.value],
                          })
                        }
                      />
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  return (
    <div className='overflow-x-auto rounded-xl border'>
      <Table data-column-lines>
        <TableHeader>
          <TableRow>
            <TableHead>{t('k57.variants.columns.item')}</TableHead>
            {grid.attributes.map((attribute) => (
              <TableHead key={attribute.id}>{attribute.name}</TableHead>
            ))}
            <TableHead className='text-right'>
              {t('k57.variants.columns.stock')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {grid.variants.map((variant) => (
            <TableRow key={variant.id}>
              <TableCell>
                <Link
                  to={`${ITEM_PATH}/${variant.id}`}
                  className='font-medium hover:underline'
                >
                  {variant.name}
                </Link>
                <span className='block text-xs text-muted-foreground'>
                  {variant.code}
                </span>
              </TableCell>
              {grid.attributes.map((attribute) => (
                <TableCell key={attribute.id}>
                  {variant.attributes[attribute.id] ?? ''}
                </TableCell>
              ))}
              <TableCell className='text-right tabular-nums'>
                {numberText(variant.stockQty, i18n.language, 3)} {unit}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function VariantsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const id = String(page.bundle.record.id);
  const isTemplate = page.bundle.record.hasVariants === true;
  const grid = useVariantGrid(id, isTemplate).data?.data ?? null;
  const [dialog, setDialog] = useState<
    { readonly preset: Record<string, readonly string[]> } | undefined
  >();
  const [one, setOne] = useState<Record<string, readonly string[]> | undefined>();
  // The head's "Tạo biến thể" comes here with `createVariants=1`: the dialog opens once and the mark goes.
  const [params, setParams] = useSearchParams();
  const asked = params.get('createVariants') === '1';
  const ready = Boolean(grid) && isTemplate && page.editable;
  // Open while the mark stands; closing takes the mark away so a reload does not open it again.
  const shown = dialog ?? (asked && ready ? { preset: {} } : undefined);
  const closeDialog = () => {
    setDialog(undefined);
    if (!asked) return;
    const next = new URLSearchParams(params);
    next.delete('createVariants');
    setParams(next, { replace: true });
  };
  // The variants a job is making: how many the tab waits for, counted from the variants there are when it was queued.
  const [waiting, setWaiting] = useState<{
    target: number;
    count: number;
    since: number;
  }>();
  const have = grid?.variants.length ?? 0;
  const waits = waiting !== undefined && have < waiting.target;
  useEffect(() => {
    if (!waits) return;
    const timer = window.setInterval(() => {
      // A run that never ends (its job lost) stops being waited for after ten minutes.
      if (waiting && Date.now() - waiting.since > 10 * 60_000) setWaiting(undefined);
      else
        announceDataChange({ scopes: ['stock/variants', 'documents/item'] });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [waits, waiting]);
  const requestAllowed = useDocumentCan(REQUEST_KEY, 'create').can;
  if (!isTemplate) return null;
  if (!grid) return null;
  const canCreate = page.editable;
  // Mock bien-the.html: the variant that sells fastest, when its stock will not last long, with a way to ask for more.
  const fastest = grid.variants
    .filter((variant) => variant.issuedQty > 0 && variant.coverDays !== null)
    .sort((a, b) => b.issuedQty - a.issuedQty)[0];
  const running =
    fastest && fastest.coverDays !== null && fastest.coverDays <= 30
      ? fastest
      : undefined;
  return (
    <section className='flex flex-col gap-3'>
      <Alert data-slot='variants-template-note'>
        <Info aria-hidden />
        <AlertDescription>{t('k57.variants.templateNote')}</AlertDescription>
      </Alert>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='flex items-baseline gap-2 text-sm font-semibold'>
          {t('k57.variants.title')}
          <span className='font-normal text-muted-foreground'>
            {grid.variants.length}
          </span>
        </h2>
        <Link
          to={REPORT_PATH}
          className='inline-flex items-center gap-1 text-sm text-primary hover:underline pointer-coarse:min-h-11'
        >
          {t('k57.variants.reportLink')}
          <ChevronRight aria-hidden className='size-4' />
        </Link>
      </div>
      {grid.attributes.length === 0 ? (
        <EmptyState
          icon={Layers}
          tone='teal'
          title={t('k57.variants.noAttributes')}
          description={t('k57.variants.noAttributesText')}
        />
      ) : (
        <VariantGridTable
          grid={grid}
          onMake={canCreate ? (preset) => setOne(preset) : () => {}}
        />
      )}
      {running ? (
        <div
          data-slot='variants-reorder'
          className='flex items-start gap-3 rounded-lg border border-primary/15 bg-primary/8 px-3 py-2.5 text-13'
        >
          <Lightbulb aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
          <div className='flex min-w-0 flex-col items-start gap-2'>
            <p>
              <span className='font-medium'>
                {t('k57.variants.reorderTitle', {
                  code: running.code ?? running.name,
                  stock: numberText(running.stockQty, i18n.language, 3),
                  out: numberText(running.issuedQty, i18n.language, 3),
                  unit: grid.template.stockUomName ?? '',
                })}
              </span>{' '}
              {t('k57.variants.reorderText', {
                days: Math.max(Math.round(running.coverDays ?? 0), 0),
              })}
            </p>
            {requestAllowed ? (
              <Button
                variant='secondary'
                size='sm'
                nativeButton={false}
                className='pointer-coarse:h-11'
                render={
                  <Link
                    to={`${REQUEST_PATH}/new?item=${encodeURIComponent(running.id)}&qty=${Math.round(running.issuedQty)}`}
                  />
                }
              >
                {t('k57.variants.reorderButton')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {one ? (
        <CreateOneVariantDialog
          grid={grid}
          preset={one}
          onClose={() => setOne(undefined)}
        />
      ) : null}
      {waiting && waits ? (
        <Alert data-slot='variants-in-background'>
          <AlertDescription>
            {t('k57.variants.inBackground', {
              made: Math.max(have - waiting.target + waiting.count, 0),
              count: waiting.count,
            })}
          </AlertDescription>
        </Alert>
      ) : null}
      {shown ? (
        <CreateVariantsDialog
          grid={grid}
          presets={shown.preset}
          onClose={closeDialog}
          onQueued={(count) =>
            setWaiting({ target: have + count, count, since: Date.now() })
          }
        />
      ) : null}
    </section>
  );
}
