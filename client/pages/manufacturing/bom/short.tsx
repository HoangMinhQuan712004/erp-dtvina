/** Định mức, the short form (sx-moi-dinh-muc): what is made and for how much at the left, materials and operations at the right. */
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, type ReactElement, type ReactNode } from 'react';

import type { DescribedField } from '#components/document-list';
import {
  DocBar,
  DocErrorStrip,
  DocLines,
  focusDocField,
  useOpenRowControl,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { ItemUnitSelect } from '#components/item-unit-select';
import {
  ShortAmount,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortTable,
  ShortToolbar,
  SHORT_WIDTH,
} from '#components/short-form';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import { useFeatureOff } from '#lib/features';

import { DocControl } from '../../accounting/payments/doc-control.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { textOf, type LineDraft } from '../../catalogs/form-model.js';
import { fieldId } from '../../catalogs/noun.js';
import { useCatalogRows } from '../../stock/catalog-rows.js';
import { OperationEditor } from '../flow/editor.js';
import { MadeHead, Made } from '../short/parts.js';
import { useBomDraft, type BomFieldsProps } from './fields.js';
import { BOM_KEY } from './model.js';

export function BomShortForm({
  description,
  draft,
  onChange,
  problems,
  refs,
  idPrefix,
  bar,
}: BomFieldsProps & {
  readonly onChange: NonNullable<BomFieldsProps['onChange']>;
}): ReactElement {
  const { t } = useTranslation();
  const noStock = useFeatureOff('stock');
  const uoms = useCatalogRows('uom');
  const openRow = useOpenRowControl();
  const {
    setValues,
    patchRow,
    pickProduct,
    pickMaterial,
    pickRouting,
    setWithOperations,
    setOperations,
    addRow,
    removeRow,
  } = useBomDraft(draft, onChange);
  const values = draft.values;
  const items = draft.lines.items ?? [];
  const operations = draft.lines.operations ?? [];
  const withOperations = values.withOperations === 'true';
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingShort.bom.${key}`, options);
  const full = (key: string): string => t(`manufacturingScreens.bom.${key}`);
  const byName = new Map(description.fields.map((f) => [f.name, f]));
  const lineFields =
    description.lines.find((line) => line.key === 'items')?.fields ?? [];
  const lineField = (name: string): DescribedField | undefined =>
    lineFields.find((f) => f.name === name);
  const title = (name: string): string => {
    const field = byName.get(name);
    return field ? t(field.title) : name;
  };

  // The person starts in "Làm ra".
  useEffect(() => {
    if (values.itemId || matchMedia('(pointer: coarse)').matches) return;
    const timer = setTimeout(
      () => document.getElementById(fieldId(idPrefix, 'itemId'))?.focus(),
      250,
    );
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const line = /^lines\.(items|operations)\.(\d+)\.(.+)$/u.exec(path);
    if (!line) return { field: path, label: `${title(path)}: ${message}` };
    const row = (line[1] === 'items' ? items : operations)[Number(line[2])];
    return {
      field: row?.key ?? path,
      label: t('manufacturingScreens.bom.rowError', {
        row: Number(line[2]) + 1,
        field: '',
        message,
      }),
      reveal: () => {
        if (row && line[1] === 'items') openRow.set(row.key);
      },
    };
  });

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: full('columns.material'),
      role: 'name',
      width: 'minmax(13.75rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'qty',
      header: full('columns.qty'),
      role: 'quantity',
      width: SHORT_WIDTH.qty,
      required: true,
    },
    {
      key: 'uom',
      header: full('columns.uom'),
      role: 'text',
      width: SHORT_WIDTH.uom,
    },
    ...(noStock
      ? []
      : [
          {
            key: 'warehouse',
            header: text('takeFrom'),
            role: 'text' as const,
            width: SHORT_WIDTH.own,
          },
        ]),
  ];

  const cell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    const id = fieldId(idPrefix, `items-${index}-${column.key}`);
    const error = (name: string): boolean =>
      Boolean(problems[`lines.items.${index}.${name}`]);
    if (column.key === 'item') {
      const field = lineField('itemId');
      return (
        <ShortItem
          itemCode={row.values.itemId ?? ''}
          title={textOf(row.values.itemName) || undefined}
          // ERPNext allows the product as its own material; said at the row, for it is more often a wrong pick.
          sub={
            Boolean(values.itemId) && row.values.itemId === values.itemId
              ? t('manufacturingScreens.bom.sameAsProduct')
              : undefined
          }
          subTone='warn'
        >
          {field ? (
            <DocControl
              docType={BOM_KEY}
              field={field}
              line='items'
              id={fieldId(idPrefix, `items-${index}-item`)}
              label={full('columns.material')}
              value={row.values.itemId ?? ''}
              onChange={(next) => pickMaterial(row.key, next)}
              head={row.values}
              refs={refs}
              invalid={error('itemId')}
              clearable={false}
              placeholder={full('pickMaterial')}
              className='w-full min-w-0'
            />
          ) : null}
        </ShortItem>
      );
    }
    if (column.key === 'qty')
      return (
        <NumberCell
          id={id}
          value={row.values.qty ?? ''}
          onChange={(next) =>
            patchRow('items', row.key, (held) => ({ ...held, qty: next }))
          }
          unit='number'
          label={full('columns.qty')}
          invalid={error('qty')}
          className='w-full min-w-0 pointer-coarse:h-11'
        />
      );
    if (column.key === 'uom')
      return row.values.itemId ? (
        <ItemUnitSelect
          id={id}
          itemId={row.values.itemId}
          value={row.values.uomId ?? ''}
          label={full('columns.uom')}
          onChange={(next, factor) =>
            patchRow('items', row.key, (held) => ({
              ...held,
              uomId: next,
              conversionFactor: String(factor ?? 1),
            }))
          }
          className='w-full min-w-0 gap-1 px-2 text-left pointer-coarse:h-11'
        />
      ) : null;
    const field = lineField('sourceWarehouseId');
    return field && row.values.itemId ? (
      <DocControl
        docType={BOM_KEY}
        field={field}
        line='items'
        id={id}
        label={text('takeFrom')}
        value={row.values.sourceWarehouseId ?? ''}
        onChange={(next) =>
          patchRow('items', row.key, (held) => ({
            ...held,
            sourceWarehouseId: next,
          }))
        }
        head={row.values}
        refs={refs}
        clearable
        placeholder={text('fromOrder')}
        className='w-full min-w-0'
      />
    ) : null;
  };

  const quantity = values.quantity ?? '';
  const loss = Number(values.processLossPercentage) || 0;
  const good =
    Math.round((Number(quantity) || 0) * (1 - loss / 100) * 1000) / 1000;
  const unit = uoms.name(values.uomId);

  const itemField = byName.get('itemId');
  const routingField = byName.get('routingId');
  const flag = (name: 'isDefault' | 'withOperations'): ReactElement => (
    <ShortFact name={name} label={text(name)}>
      <label
        data-mfg-switch
        className='flex w-full items-center justify-end pointer-coarse:min-h-11'
      >
        <Switch
          aria-label={text(name)}
          checked={values[name] === 'true'}
          onCheckedChange={(next) =>
            name === 'withOperations'
              ? setWithOperations(next)
              : setValues({ isDefault: String(next) })
          }
        />
      </label>
    </ShortFact>
  );

  return (
    <ShortForm
      className='mfg-short mfg-bom'
      strip={<DocErrorStrip errors={errors} />}
      left={
        <>
          <MadeHead itemId={values.itemId ?? ''}>
            <Made
              label={text('made')}
              required
              field='itemId'
              error={problems.itemId}
            >
              {itemField ? (
                <DocControl
                  docType={BOM_KEY}
                  field={itemField}
                  id={fieldId(idPrefix, 'itemId')}
                  label={text('made')}
                  value={values.itemId ?? ''}
                  onChange={(next) => {
                    pickProduct(next);
                    if (next)
                      setTimeout(
                        () =>
                          document
                            .getElementById(fieldId(idPrefix, 'quantity'))
                            ?.focus(),
                        50,
                      );
                  }}
                  head={values}
                  refs={refs}
                  invalid={Boolean(problems.itemId)}
                  clearable={false}
                  placeholder={full('head.pickItem')}
                  className='w-full min-w-0'
                />
              ) : null}
            </Made>
          </MadeHead>
          <ShortAmount
            field='quantity'
            label={text('per')}
            required
            error={problems.quantity}
            unit={unit}
          >
            <Input
              id={fieldId(idPrefix, 'quantity')}
              inputMode='decimal'
              aria-label={text('per')}
              value={quantity}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => {
                const next = event.target.value.replace(',', '.');
                if (/^\d*\.?\d*$/u.test(next)) setValues({ quantity: next });
              }}
            />
          </ShortAmount>
          <ShortFacts>
            <ShortFact
              name='processLossPercentage'
              label={text('loss')}
              error={problems.processLossPercentage}
              htmlFor={fieldId(idPrefix, 'loss')}
            >
              <span className='flex w-full items-center gap-2'>
                <Input
                  id={fieldId(idPrefix, 'loss')}
                  inputMode='decimal'
                  value={values.processLossPercentage ?? ''}
                  placeholder='0'
                  onChange={(event) => {
                    const next = event.target.value.replace(',', '.');
                    if (/^\d*\.?\d*$/u.test(next))
                      setValues({ processLossPercentage: next });
                  }}
                />
                <span className='pr-1 text-muted-foreground'>%</span>
              </span>
            </ShortFact>
            {flag('isDefault')}
            {flag('withOperations')}
            <ShortFact
              name='description'
              label={text('note')}
              htmlFor={fieldId(idPrefix, 'description')}
              error={problems.description}
            >
              <Input
                id={fieldId(idPrefix, 'description')}
                value={values.description ?? ''}
                placeholder={text('noteHint')}
                onChange={(event) =>
                  setValues({ description: event.target.value })
                }
              />
            </ShortFact>
          </ShortFacts>
          {loss > 0 ? (
            <p className='text-13 text-muted-foreground'>
              {text('good', {
                good: String(good).replace('.', ','),
                uom: unit,
              })}
            </p>
          ) : null}
        </>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field, first.reveal);
            }}
            onDiscard={bar.onDiscard}
            discardOnPhone
            send={bar.send}
            sendInline
            busy={bar.busy}
            primary={{
              label: full('saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : null
      }
    >
      <ShortToolbar
        title={text('materials')}
        count={text('kinds', {
          count: items.filter((row) => row.values.itemId).length,
        })}
      />
      <ShortTable>
        <DocLines<LineDraft & { readonly id: string }>
          mode='edit'
          short
          shortCardColumns={['qty', 'uom']}
          tableId={`documents.${BOM_KEY}.items`}
          rows={items.map((row) => ({ ...row, id: row.key }))}
          columns={columns}
          renderCell={cell}
          enterFlow={{
            item: 'item',
            stops: ['qty'],
            picked: (row) => row.values.itemId ?? '',
          }}
          addHint={t('shortForms.enterHint')}
          cellDeps={[t, refs, problems, uoms.rows, values.itemId]}
          addLabel={full('addMaterial')}
          onAdd={addRow}
          onRemove={(row) => removeRow(row.id)}
          openControl={openRow}
          rowLabel={(_row, index) =>
            t('manufacturingScreens.bom.rowLabel', { number: index + 1 })
          }
          rowTitle={(row) => textOf(row.values.itemName)}
        />
      </ShortTable>
      {withOperations ? (
        <OperationEditor
          docType={BOM_KEY}
          lineFields={
            description.lines.find((line) => line.key === 'operations')
              ?.fields ?? []
          }
          rows={operations}
          onChange={setOperations}
          refs={refs}
          problems={problems}
          idPrefix={idPrefix}
          tools={
            routingField ? (
              <div
                data-doc-field='routingId'
                className='w-[250px] max-w-full pointer-coarse:w-[290px]'
              >
                <DocControl
                  docType={BOM_KEY}
                  field={routingField}
                  id={fieldId(idPrefix, 'routingId')}
                  label={title('routingId')}
                  value={values.routingId ?? ''}
                  onChange={pickRouting}
                  head={values}
                  refs={refs}
                  clearable
                  clamp={1}
                  placeholder={full('pickRouting')}
                  className='w-full min-w-0'
                />
              </div>
            ) : null
          }
        />
      ) : null}
    </ShortForm>
  );
}
