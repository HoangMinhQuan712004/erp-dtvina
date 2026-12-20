import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Hash } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { FormDialog, OverlayFooter, OverlayHeader } from '#components/overlay';
import { TileLead } from '#components/overlay/overlay-header';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { dayText } from '#lib/day-text';

import { serialList } from './serial-list.js';

interface Pickable {
  readonly serialNo: string;
  readonly batchNo: string | null;
  readonly postingDate: string | null;
  readonly purchaseRate: number;
}

/**
 * The "Số sê-ri" cell of a voucher line (docs/design/kho-ui-k57.md, mục 3; mock se-ri.html `?s=phieu-nhap`, `?s=phieu-xuat`): the count
 * "N trên M" and a dialog. A receipt pastes or scans the numbers, one to a line, and leaves it empty to let the item's series number
 * them; an issue picks among the serials that are in the warehouse (`GET stock/serials/pick`), oldest first.
 */
export function SerialCell({
  itemCode,
  warehouse,
  qty,
  value,
  onChange,
  receives,
  invalid,
  editable,
}: {
  readonly itemCode: string;
  readonly warehouse: string;
  readonly qty: number;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly receives: boolean;
  readonly invalid?: boolean;
  readonly editable: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const have = serialList(value).length;
  const whole = Math.round(qty);
  return (
    <>
      <Button
        type='button'
        variant='outline'
        size='sm'
        aria-invalid={invalid ? true : undefined}
        onClick={() => setOpen(true)}
        className='h-8 w-full justify-start gap-2 pointer-coarse:h-11'
      >
        <Hash aria-hidden />
        {have === 0 && receives && editable
          ? t('k57b.serialCell.auto')
          : t('k57b.serialCell.count', { have, whole })}
      </Button>
      {open ? (
        <SerialDialog
          itemCode={itemCode}
          warehouse={warehouse}
          whole={whole}
          value={value}
          receives={receives}
          editable={editable}
          onClose={() => setOpen(false)}
          onSave={(next) => {
            onChange(next);
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function SerialDialog({
  itemCode,
  warehouse,
  whole,
  value,
  receives,
  editable,
  onClose,
  onSave,
}: {
  readonly itemCode: string;
  readonly warehouse: string;
  readonly whole: number;
  readonly value: string;
  readonly receives: boolean;
  readonly editable: boolean;
  readonly onClose: () => void;
  readonly onSave: (next: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [text, setText] = useState(() => serialList(value).join('\n'));
  const [chosen, setChosen] = useState<readonly string[]>(() => serialList(value));
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<readonly Pickable[]>([]);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (receives || !warehouse) return;
    let live = true;
    const query = new URLSearchParams({
      itemCode,
      warehouse,
      limit: '200',
      ...(search.trim() ? { q: search.trim() } : {}),
    }).toString();
    void api
      .request<{ data: { rows: Pickable[]; total: number } }>({
        path: `stock/serials/pick?${query}`,
      })
      .then(({ data }) => {
        if (!live) return;
        setRows(data.rows);
        setTotal(data.total);
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, itemCode, warehouse, search, receives]);
  const pasted = serialList(text);
  const count = receives ? pasted.length : chosen.length;
  const toggle = (serial: string): void =>
    setChosen((current) =>
      current.includes(serial)
        ? current.filter((one) => one !== serial)
        : [...current, serial],
    );
  return (
    <FormDialog
      open
      onClose={onClose}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={Hash} tone='teal' />}
          title={t('k57b.serialCell.title')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('k57b.serialCell.save'),
            onClick: () =>
              onSave((receives ? pasted : chosen).join('\n')),
            disabled: !editable,
          }}
        />
      }
    >
      <div className='flex flex-col gap-3'>
        <p className='text-sm text-muted-foreground'>
          {t('k57b.serialCell.chosen', { have: count, whole })}
        </p>
        {receives ? (
          <>
            <Textarea
              value={text}
              rows={8}
              disabled={!editable}
              aria-label={t('k57b.serialCell.title')}
              placeholder={t('k57b.serialCell.placeholder')}
              onChange={(event) => setText(event.target.value)}
            />
            <p className='text-xs text-muted-foreground'>
              {t('k57b.serialCell.autoNote')}
            </p>
          </>
        ) : !warehouse ? (
          <p className='text-sm text-muted-foreground'>
            {t('k57b.serialCell.pickWarehouse')}
          </p>
        ) : (
          <>
            <Input
              type='search'
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label={t('k57b.serialCell.search')}
              placeholder={t('k57b.serialCell.search')}
            />
            {failed ? (
              <p className='text-sm text-destructive'>
                {t('k57b.serialCell.failed')}
              </p>
            ) : rows.length === 0 ? (
              <p className='text-sm text-muted-foreground'>
                {t('k57b.serialCell.none')}
              </p>
            ) : (
              <ul className='flex max-h-80 flex-col overflow-y-auto rounded-md border'>
                {rows.map((row) => (
                  <li key={row.serialNo}>
                    <label className='flex items-center gap-3 px-3 py-2 hover:bg-muted pointer-coarse:min-h-11'>
                      <Checkbox
                        checked={chosen.includes(row.serialNo)}
                        disabled={!editable}
                        onCheckedChange={() => toggle(row.serialNo)}
                      />
                      <span className='font-medium'>{row.serialNo}</span>
                      <span className='ml-auto text-xs text-muted-foreground'>
                        {row.batchNo ? `${row.batchNo} ` : ''}
                        {row.postingDate ? dayText(row.postingDate) : ''}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {total > rows.length ? (
              <p className='text-xs text-muted-foreground'>
                {t('k57b.serialCell.more', { shown: rows.length, total })}
              </p>
            ) : null}
          </>
        )}
      </div>
    </FormDialog>
  );
}
