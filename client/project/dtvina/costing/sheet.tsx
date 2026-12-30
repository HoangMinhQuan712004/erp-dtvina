import { useTranslation } from '@nocobase/i18n/client';
import { Cog, Package, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import type { CatalogRefs } from '#components/document-list';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import { NumberCell } from '../../../pages/accounting/invoices/number-cell.js';
import {
  formatAmount,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import { useCatalogNoun } from '../../../pages/catalogs/noun.js';
import {
  amountOf,
  COST_GROUPS,
  COSTING,
  lineAmount,
  type CostGroup,
} from './model.js';

/** What a line of the group is picked from; a line of the others is only named. */
const PICKED: Partial<
  Record<CostGroup, { field: string; type: string; icon: typeof Package }>
> = {
  mat: { field: 'itemId', type: 'item', icon: Package },
  add: { field: 'itemId', type: 'item', icon: Package },
  depr: { field: 'workstationId', type: 'workstation', icon: Cog },
};

/** The five groups, one table each, from the top down. */
export function CostSheet({
  rows,
  onChange,
  onSuggest,
  suggesting,
  readOnly,
  priced,
  errors,
  refs,
}: {
  readonly rows: readonly LineDraft[];
  readonly onChange: (rows: readonly LineDraft[]) => void;
  readonly onSuggest: (group: CostGroup) => void;
  readonly suggesting: boolean;
  readonly readOnly: boolean;
  /** The person may see money. */
  readonly priced: boolean;
  /** By `lines.items.<place>.<field>`. */
  readonly errors: Readonly<Record<string, string>>;
  readonly refs?: CatalogRefs;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const noun = useCatalogNoun();
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), i18n.language);
  const word = (name: string): string => t(`dtvCosting.fields.${name}`);
  const patch = (key: string, change: Readonly<Record<string, string>>): void =>
    onChange(
      rows.map((row) =>
        row.key === key
          ? { ...row, values: { ...row.values, ...change } }
          : row,
      ),
    );
  const add = (group: CostGroup): void =>
    onChange([
      ...rows,
      { key: `new-${Date.now()}-${rows.length}`, values: { group, qty: '1' } },
    ]);

  return (
    <div className='flex min-w-0 flex-col gap-6'>
      {COST_GROUPS.map((group) => {
        const picked = PICKED[group];
        const own = rows.filter((row) => row.values.group === group);
        return (
          <section
            key={group}
            aria-label={t(`dtvCosting.groups.${group}`)}
            data-slot='dtv-costing-group'
            className='flex min-w-0 flex-col gap-2'
          >
            <div className='flex flex-wrap items-center gap-2'>
              <h3 className='mr-auto text-sm font-semibold'>
                {t(`dtvCosting.groups.${group}`)}
              </h3>
              {readOnly ? null : (
                <>
                  <Button
                    size='sm'
                    variant='outline'
                    disabled={suggesting}
                    onClick={() => onSuggest(group)}
                  >
                    <Sparkles aria-hidden />
                    {t('dtvCosting.suggest.button')}
                  </Button>
                  <Button
                    size='sm'
                    variant='outline'
                    onClick={() => add(group)}
                  >
                    <Plus aria-hidden />
                    {t('dtvCosting.addLine')}
                  </Button>
                </>
              )}
            </div>
            <div className='overflow-x-auto rounded-lg border'>
              <Table className='min-w-[42rem]'>
                <TableHeader>
                  <TableRow>
                    <TableHead>{word('lineName')}</TableHead>
                    <TableHead className='w-36'>{word('basis')}</TableHead>
                    <TableHead className='w-28 text-right'>
                      {word('qty')}
                    </TableHead>
                    {priced ? (
                      <>
                        <TableHead className='w-32 text-right'>
                          {word('price')}
                        </TableHead>
                        <TableHead className='w-32 text-right'>
                          {t('dtvCosting.amount')}
                        </TableHead>
                      </>
                    ) : null}
                    {readOnly ? null : <TableHead className='w-11' />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {own.map((row) => {
                    const place = rows.indexOf(row);
                    const error = (name: string): string | undefined =>
                      errors[`lines.items.${place}.${name}`];
                    const values = row.values;
                    const link = picked ? (values[picked.field] ?? '') : '';
                    const title =
                      values.name ||
                      (picked && link
                        ? (refs?.[picked.type]?.[link]?.name ?? '')
                        : '');
                    const said =
                      error('name') ?? error('qty') ?? error('price');
                    return (
                      <TableRow key={row.key}>
                        <TableCell className='whitespace-normal'>
                          {readOnly ? (
                            title
                          ) : picked ? (
                            <CatalogPicker
                              label={word('lineName')}
                              noun={noun(picked.type)}
                              source={`documents/${COSTING}/options/items.${picked.field}`}
                              value={link || null}
                              selected={
                                link ? refs?.[picked.type]?.[link] : undefined
                              }
                              emptyText={title || undefined}
                              onChange={(id, option) =>
                                patch(row.key, {
                                  [picked.field]: id ?? '',
                                  name: option?.name ?? '',
                                })
                              }
                              icon={picked.icon}
                              tone='orange'
                              invalid={Boolean(error('name'))}
                            />
                          ) : (
                            <Input
                              aria-label={word('lineName')}
                              value={values.name ?? ''}
                              maxLength={255}
                              aria-invalid={Boolean(error('name')) || undefined}
                              onChange={(event) =>
                                patch(row.key, { name: event.target.value })
                              }
                            />
                          )}
                          {said ? (
                            <p
                              role='alert'
                              className='mt-1 text-xs text-destructive'
                            >
                              {said}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className='whitespace-normal'>
                          {readOnly ? (
                            values.basis
                          ) : (
                            <Input
                              aria-label={word('basis')}
                              value={values.basis ?? ''}
                              maxLength={140}
                              onChange={(event) =>
                                patch(row.key, { basis: event.target.value })
                              }
                            />
                          )}
                        </TableCell>
                        {(priced ? ['qty', 'price'] : ['qty']).map((name) => (
                          <TableCell
                            key={name}
                            className='text-right tabular-nums'
                          >
                            {readOnly ? (
                              formatAmount(values[name] ?? '', i18n.language)
                            ) : (
                              <NumberCell
                                label={word(name)}
                                unit={name === 'price' ? 'money' : 'number'}
                                value={values[name] ?? ''}
                                invalid={Boolean(error(name))}
                                onChange={(value) =>
                                  patch(row.key, { [name]: value })
                                }
                              />
                            )}
                          </TableCell>
                        ))}
                        {priced ? (
                          <TableCell className='text-right font-medium tabular-nums'>
                            {money(lineAmount(row))}
                          </TableCell>
                        ) : null}
                        {readOnly ? null : (
                          <TableCell>
                            <Button
                              size='icon-sm'
                              variant='ghost'
                              aria-label={t('dtvCosting.removeLine')}
                              onClick={() =>
                                onChange(
                                  rows.filter((one) => one.key !== row.key),
                                )
                              }
                            >
                              <Trash2 aria-hidden />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                  {own.length ? null : (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className='text-center text-muted-foreground'
                      >
                        {t('dtvCosting.noLine')}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            {priced ? (
              <p className='text-right text-sm'>
                {t('dtvCosting.groupSum')}{' '}
                <b className='tabular-nums'>{money(amountOf(own))}</b>
              </p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
