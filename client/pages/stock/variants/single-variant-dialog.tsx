import { useTranslation } from '@nocobase/i18n/client';
import { Layers, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { FormDialog, OverlayFooter, OverlayHeader } from '#components/overlay';
import { TileLead } from '#components/overlay/overlay-header';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { announceDataChange } from '#hooks/use-data-changes';

import { isRefusal, numberText, useStockWrite } from '../data.js';
import type { VariantGrid } from './use-variant-grid.js';

const ITEM_PATH = '/stock/items';

/**
 * "Tạo một biến thể" (mock bien-the.html `tao-trung`; item.js 1284-1340): one value of each attribute. A combination that already has
 * a variant says so with the stock it holds and opens it, instead of making a second one.
 */
export function CreateOneVariantDialog({
  grid,
  preset,
  onClose,
}: {
  readonly grid: VariantGrid;
  /** The values the cell the person pressed "Tạo" on already holds (one value of each attribute, by attribute id). */
  readonly preset?: Readonly<Record<string, readonly string[]>>;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const write = useStockWrite();
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(
      Object.entries(preset ?? {}).flatMap(([attribute, values]) =>
        values[0] ? [[attribute, values[0]]] : [],
      ),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const complete = grid.attributes.every((attribute) => chosen[attribute.id]);
  const there = useMemo(
    () =>
      complete
        ? grid.variants.find((variant) =>
            grid.attributes.every(
              (attribute) =>
                variant.attributes[attribute.id] === chosen[attribute.id],
            ),
          )
        : undefined,
    [complete, grid, chosen],
  );
  const unit = grid.template.stockUomName ?? '';
  const submit = async (): Promise<void> => {
    setBusy(true);
    setFailure('');
    try {
      await write(
        'POST',
        `stock/variants/${encodeURIComponent(grid.template.id)}`,
        { combinations: [chosen] },
        ['stock/variants', 'documents/item'],
      );
      announceDataChange({ scopes: ['stock/variants', 'documents/item'] });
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
      size='md'
      busy={busy}
      header={
        <OverlayHeader
          lead={<TileLead icon={Layers} tone='teal' />}
          eyebrow={grid.template.name}
          title={t('k57.variants.createOneTitle')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('k57.variants.create'),
            onClick: () => void submit(),
            busy,
            disabled: !complete || there !== undefined,
          }}
        />
      }
    >
      <div className='flex flex-col gap-3'>
        {grid.attributes.map((attribute) => (
          <label
            key={attribute.id}
            className='flex flex-col gap-1.5 text-sm font-medium'
          >
            {attribute.name}
            <Select
              value={chosen[attribute.id] ?? ''}
              onValueChange={(value) =>
                setChosen((current) => ({
                  ...current,
                  [attribute.id]: value ?? '',
                }))
              }
            >
              <SelectTrigger
                aria-label={attribute.name}
                className='w-full pointer-coarse:h-11'
              >
                <SelectValue
                  placeholder={t('k57.variants.pickValue', {
                    name: attribute.name,
                  })}
                />
              </SelectTrigger>
              <SelectContent>
                {attribute.values.map((value) => (
                  <SelectItem key={value.value} value={value.value}>
                    {value.value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        ))}
        {there ? (
          <Alert data-slot='variant-exists'>
            <TriangleAlert aria-hidden />
            <AlertDescription className='flex flex-wrap items-center gap-x-3 gap-y-2'>
              <span className='min-w-0 flex-1'>
                <span className='font-medium'>
                  {t('k57.variants.exists', { code: there.code ?? there.name })}
                </span>{' '}
                {t('k57.variants.existsStock', {
                  qty: numberText(there.stockQty, i18n.language, 3),
                  unit,
                })}
              </span>
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:h-11'
                nativeButton={false}
                render={<Link to={`${ITEM_PATH}/${there.id}`} />}
              >
                {t('k57.variants.openExisting', {
                  code: there.code ?? there.name,
                })}
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {failure ? (
          <Alert variant='destructive'>
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </FormDialog>
  );
}
