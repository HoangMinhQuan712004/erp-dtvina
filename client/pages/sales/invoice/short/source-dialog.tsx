import { useTranslation } from '@nocobase/i18n/client';
import { PackagePlus } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { dayText } from '#lib/day-text';

import type { LineDraft } from '../../../catalogs/form-model.js';
import { useCustomerSources, type SourceDocument } from '../source-lines.js';
import { useApplySources, type ApplySources } from '../apply-sources.js';

/**
 * "Lấy từ phiếu giao, đơn bán" of the short invoice: the customer's notes and orders still to bill as a table with a box a
 * row, several taken at once. Cards on a phone. A line already on the invoice is not offered again.
 */
export function ShortSources({
  customer,
  ...apply
}: ApplySources & { readonly customer: string }): ReactElement | null {
  const { t } = useTranslation();
  const sources = useCustomerSources(
    `customer=${encodeURIComponent(customer)}`,
    Boolean(customer),
  );
  const run = useApplySources(apply);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const taken = new Set(
    (apply.draft().lines.items ?? []).map((row: LineDraft) => row.key),
  );
  const found: SourceDocument[] = sources
    ? [...sources.notes, ...sources.orders]
        .map((one) => ({
          ...one,
          lines: one.lines.filter((line) => !taken.has(`src-${line.id}`)),
        }))
        .filter((one) => one.lines.length)
    : [];
  if (!found.length) return null;
  const words = (key: string, more?: Record<string, unknown>) =>
    t(`saleInvoiceShort.${key}`, more);
  const kindName = (one: SourceDocument): string =>
    t(`sales.screens.invoice.sources.${one.kind}`);
  const day = (one: SourceDocument): string =>
    dayText((one.date ?? '').slice(0, 10));
  const toggle = (id: string, on: boolean): void =>
    setChosen(on ? [...chosen, id] : chosen.filter((item) => item !== id));
  const all = chosen.length === found.length;
  const box = (one: SourceDocument): ReactElement => (
    <Checkbox
      aria-label={one.number}
      checked={chosen.includes(one.id)}
      onCheckedChange={(on) => toggle(one.id, Boolean(on))}
    />
  );
  return (
    <div>
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='pointer-coarse:min-h-11'
        onClick={() => {
          setChosen([]);
          setOpen(true);
        }}
      >
        <PackagePlus aria-hidden />
        {words('take')}
      </Button>
      {open ? (
        <FormDialog
          open
          onClose={() => setOpen(false)}
          size='md'
          header={
            <OverlayHeader
              lead={<TileLead icon={PackagePlus} tone='teal' />}
              eyebrow={words('takeHint')}
              title={words('take')}
            />
          }
          footer={
            <OverlayFooter
              primary={{
                label: words('takeCount', { count: chosen.length }),
                disabled: !chosen.length,
                onClick: () => {
                  setOpen(false);
                  void run(
                    found.filter((one) => chosen.includes(one.id)),
                    customer,
                  );
                },
              }}
            />
          }
        >
          <div data-slot='short-sources' className='@container/sources min-w-0'>
            <table className='hidden w-full border-collapse text-sm @min-[28rem]/sources:table'>
              <thead>
                <tr className='bg-muted/60 text-left text-13 text-muted-foreground [&>th]:border [&>th]:border-border [&>th]:px-3 [&>th]:py-2 [&>th]:font-medium'>
                  <th className='w-10'>
                    <Checkbox
                      aria-label={words('all')}
                      checked={all}
                      onCheckedChange={(on) =>
                        setChosen(on ? found.map((one) => one.id) : [])
                      }
                    />
                  </th>
                  <th>{words('number')}</th>
                  <th>{words('kind')}</th>
                  <th>{words('date')}</th>
                  <th className='text-right!'>{words('left')}</th>
                </tr>
              </thead>
              <tbody>
                {found.map((one) => (
                  <tr
                    key={one.id}
                    className='cursor-pointer hover:bg-muted/40 [&>td]:border [&>td]:border-border [&>td]:px-3 [&>td]:py-2'
                    onClick={(event) => {
                      if ((event.target as HTMLElement).closest('button'))
                        return;
                      toggle(one.id, !chosen.includes(one.id));
                    }}
                  >
                    <td>{box(one)}</td>
                    <td className='font-medium tabular-nums'>{one.number}</td>
                    <td>{kindName(one)}</td>
                    <td className='tabular-nums'>{day(one)}</td>
                    <td className='text-right tabular-nums'>
                      {one.lines.length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className='grid gap-2 @min-[28rem]/sources:hidden'>
              {found.map((one) => (
                <li key={one.id}>
                  <label className='flex min-h-11 items-center gap-3 rounded-lg border border-border p-3 text-sm'>
                    {box(one)}
                    <span className='min-w-0 flex-1'>
                      <span className='block font-medium tabular-nums'>
                        {one.number}
                      </span>
                      <span className='block text-13 text-muted-foreground'>
                        {`${kindName(one)}, ${words('left').toLocaleLowerCase()}: ${one.lines.length}`}
                      </span>
                    </span>
                    <span className='text-13 text-muted-foreground tabular-nums'>
                      {day(one)}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </FormDialog>
      ) : null}
    </div>
  );
}
