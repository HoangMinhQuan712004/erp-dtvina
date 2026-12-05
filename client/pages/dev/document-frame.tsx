/**
 * Development only (registered in client/routes.ts, development only): the shared document frame on made-up sales-invoice data, laid out as the mockup
 * `docs/design/mockups/accounting-redo/documents.html` has it. The words here are made-up sample data for looking at the
 * frame, never shipped: a production build leaves this module out.
 *
 * Address parameters pick the state: `screen=form|view`, `state=empty|error`, `expand=1` (the third row open),
 * `dialog=sm|md|lg`, `unlocked=1` (the posting date open).
 */
import { FileText } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocDialog,
  DocErrorStrip,
  DocField,
  DocFold,
  DocGrid,
  DocKindPicker,
  DocLines,
  DocSection,
  DocShortcuts,
  DocTotals,
  DocView,
  DocumentFrame,
  LockedDate,
  numberInputProps,
  type DocError,
  type DocLineColumn,
  type DocMetaItem,
} from '#components/document-form';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { cn } from 'cn';

interface Row {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly qty: number;
  readonly rate: number;
  readonly pct: number;
}

const CUSTOMER = 'Công ty TNHH Một thành viên Phân phối Điện máy Sao Mai';
const TAX_LINE = 'MST 0112953177. 12 Nguyễn Trãi, Thanh Xuân, Hà Nội';

const ROWS: readonly Row[] = [
  {
    id: 'r1',
    name: 'Máy tính All-in-One Asus V440VAK 23.8 inch',
    unit: 'Cái',
    qty: 1,
    rate: 16_900_000,
    pct: 0,
  },
  {
    id: 'r2',
    name: 'Bàn phím cơ không dây Keychron K2 V2',
    unit: 'Cái',
    qty: 5,
    rate: 1_890_000,
    pct: 0,
  },
  {
    id: 'r3',
    name: 'Chuột không dây Logitech M331 Silent Plus',
    unit: 'Cái',
    qty: 2,
    rate: 450_000,
    pct: 10,
  },
];

const money = (value: number): string =>
  new Intl.NumberFormat('vi-VN').format(Math.round(value));
const lineTotal = (row: Row): number =>
  row.qty * row.rate * (1 - row.pct / 100);

const COLUMNS: readonly DocLineColumn[] = [
  { key: 'name', header: 'Mặt hàng', role: 'name' },
  { key: 'qty', header: 'Số lượng', role: 'quantity' },
  { key: 'rate', header: 'Đơn giá', role: 'rate' },
  { key: 'pct', header: 'CK %', role: 'percent' },
  { key: 'amount', header: 'Thành tiền', role: 'amount' },
];
const VIEW_COLUMNS: readonly DocLineColumn[] = COLUMNS.filter(
  (column) => column.key !== 'pct',
);

/**
 * A chosen link (item, account, cost centre) drawn as the real picker draws it: the value wraps inside the box, which
 * grows, instead of being cut with an ellipsis (`CatalogPicker` does the same). Made-up data only.
 */
function LinkBox({
  value,
  label,
  id,
}: {
  readonly value: string;
  readonly label: string;
  readonly id?: string;
}): ReactElement {
  return (
    <button
      type='button'
      id={id}
      aria-label={label}
      title={value}
      className='min-h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-left text-sm leading-5 break-words whitespace-normal pointer-coarse:min-h-11'
    >
      {value}
    </button>
  );
}

function Head({
  title,
  status,
}: {
  readonly title: string;
  readonly status: ReactElement;
}): ReactElement {
  return (
    <div className='flex items-center gap-3 border-b px-3 py-3 @min-[40rem]/doc:px-6'>
      <IconTile icon={FileText} tone='orange' size={40} />
      <div className='min-w-0'>
        <p className='text-xs text-muted-foreground'>Hoá đơn bán</p>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='text-xl leading-6 font-bold whitespace-nowrap @max-[30rem]/doc:text-lg'>
            {title}
          </h2>
          {status}
        </div>
      </div>
    </div>
  );
}

export default function DocumentFrameDev(): ReactElement {
  const [params] = useSearchParams();
  const screen = params.get('screen') === 'view' ? 'view' : 'form';
  const state = params.get('state');
  const [rows, setRows] = useState<readonly Row[]>(
    state === 'empty' ? [] : ROWS,
  );
  const [kind, setKind] = useState<'sale' | 'return' | 'debit'>('sale');
  const [customer, setCustomer] = useState(
    state === 'empty' || state === 'error' ? '' : CUSTOMER,
  );
  const [unlocked, setUnlocked] = useState(params.get('unlocked') === '1');
  const [posting, setPosting] = useState('2026-11-28');
  const [time, setTime] = useState('09:30');
  const [due, setDue] = useState('2026-12-28');
  const [open, setOpen] = useState<string | null>(
    params.get('expand') ? 'r3' : null,
  );
  const [discount, setDiscount] = useState({ pct: '', amount: '' });
  const [dialog, setDialog] = useState<'sm' | 'md' | 'lg' | null>(
    (params.get('dialog') as 'sm' | 'md' | 'lg' | null) ?? null,
  );
  const [edited, setEdited] = useState(
    state === 'editing' || state === 'error' ? 9 : 0,
  );
  const invalid = state === 'error';

  const goods = rows.reduce((sum, row) => sum + lineTotal(row), 0);
  const tax = goods * 0.1;
  const total = goods + tax;
  const change = (patch: (rows: readonly Row[]) => readonly Row[]): void => {
    setRows(patch);
    setEdited((n) => n + 1);
  };
  const edit = (id: string, patch: Partial<Row>): void =>
    change((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );

  const errors: DocError[] = useMemo(
    () =>
      invalid
        ? [
            { field: 'customer', label: 'Khách hàng: chọn khách hàng' },
            {
              field: 'r2',
              label: 'Mặt hàng 2: chưa có tài khoản doanh thu',
              reveal: () => setOpen('r2'),
            },
            { field: 'dueDate', label: 'Hạn thanh toán: trước ngày hạch toán' },
          ]
        : [],
    [invalid],
  );

  if (screen === 'view') {
    const meta: DocMetaItem[] = [
      {
        key: 'customer',
        label: 'Khách hàng',
        value: CUSTOMER,
        sub: TAX_LINE,
        span: 2,
        strong: true,
      },
      { key: 'date', label: 'Ngày hạch toán', value: '25/11/2026' },
      {
        key: 'due',
        label: 'Hạn thanh toán',
        value: '25/12/2026',
        tone: 'danger',
      },
      { key: 'po', label: 'Số đơn đặt hàng', value: 'PO-8841' },
      { key: 'list', label: 'Bảng giá bán', value: 'Bảng giá chuẩn' },
      { key: 'area', label: 'Khu vực', value: 'Hà Nội' },
      { key: 'note', label: 'Ghi chú', value: '' },
    ];
    const viewRows = ROWS.slice(0, 2);
    const viewGoods = viewRows.reduce((sum, row) => sum + lineTotal(row), 0);
    return (
      <div className='p-4'>
        <div
          data-slot='dev-pane'
          className='@container/doc mx-auto max-w-[72rem] rounded-xl border bg-background'
        >
          <Head
            title='HDB-2026-00003'
            status={
              <>
                <StatusBadge status='approved'>Trả một phần</StatusBadge>
                <span className='text-xs font-semibold text-destructive'>
                  Quá hạn 3 ngày
                </span>
              </>
            }
          />
          <DocumentFrame
            top={<DocView meta={meta} />}
            lines={
              <DocSection title='Mặt hàng' count={viewRows.length}>
                <DocLines<Row>
                  mode='view'
                  rows={viewRows}
                  columns={VIEW_COLUMNS}
                  rowLabel={(_row, index) => `Mặt hàng ${index + 1}`}
                  renderCell={(row, column) =>
                    column.key === 'name'
                      ? row.name
                      : column.key === 'qty'
                        ? `${row.qty} ${row.unit}`
                        : column.key === 'rate'
                          ? money(row.rate)
                          : money(lineTotal(row))
                  }
                />
              </DocSection>
            }
            totals={
              <DocTotals
                label='Tổng thanh toán'
                total={money(viewGoods * 1.1)}
                lines={[
                  {
                    key: 'goods',
                    label: 'Tổng tiền hàng',
                    value: money(viewGoods),
                  },
                  {
                    key: 'vat',
                    label: 'Thuế GTGT 10%',
                    value: money(viewGoods * 0.1),
                  },
                  { key: 'paid', label: 'Đã thanh toán', value: '5.000.000' },
                ]}
                progress={5_000_000 / (viewGoods * 1.1)}
                outstanding={{
                  label: 'Còn nợ',
                  value: money(viewGoods * 1.1 - 5_000_000),
                }}
                words='Hai mươi tám triệu chín trăm tám mươi lăm nghìn đồng'
                footer={
                  <div>
                    <p className='mb-1 text-xs font-semibold'>
                      Các lần thanh toán
                    </p>
                    <div className='flex items-baseline justify-between text-sm'>
                      <span>PT-2026-00002, 26/11/2026</span>
                      <span className='font-semibold text-primary tabular-nums'>
                        5.000.000
                      </span>
                    </div>
                  </div>
                }
              />
            }
            after={
              <>
                <DocFold view title='Thuế và phí' empty={false}>
                  <p className='text-sm text-muted-foreground'>
                    33311 Thuế GTGT đầu ra, 10%, {money(viewGoods * 0.1)}
                  </p>
                </DocFold>
              </>
            }
            bar={
              <DocBar
                className='@min-[40rem]/doc:hidden'
                summary={
                  <span className='grid'>
                    <span className='text-xs text-muted-foreground'>
                      Còn nợ
                    </span>
                    <span className='text-lg leading-6 font-bold tabular-nums'>
                      {money(viewGoods * 1.1 - 5_000_000)}
                    </span>
                  </span>
                }
                primary={{
                  label: 'Ghi nhận thanh toán',
                  onSelect: () => setDialog('md'),
                }}
              />
            }
          />
        </div>
        <Dialogs size={dialog} onClose={() => setDialog(null)} />
      </div>
    );
  }

  const blocked = customer ? undefined : 'Chọn khách hàng trước';
  return (
    <div className='p-4'>
      <div
        data-slot='dev-pane'
        className='@container/doc mx-auto max-w-[72rem] rounded-xl border bg-background'
      >
        <Head
          title='Mới'
          status={<StatusBadge status='draft'>Nháp</StatusBadge>}
        />
        <DocumentFrame
          strip={<DocErrorStrip errors={errors} />}
          top={
            <div className='grid gap-4'>
              <DocKindPicker
                label='Loại hoá đơn'
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'sale', label: 'Bán' },
                  { value: 'return', label: 'Trả hàng' },
                  { value: 'debit', label: 'Điều chỉnh tăng' },
                ]}
              />
              <DocGrid>
                <DocField
                  name='customer'
                  label='Khách hàng'
                  required
                  span={2}
                  htmlFor='dev-customer'
                  error={invalid && !customer ? 'Chọn khách hàng' : undefined}
                  sub={customer ? TAX_LINE : undefined}
                >
                  <Input
                    id='dev-customer'
                    value={customer}
                    aria-invalid={invalid && !customer ? true : undefined}
                    onChange={(event) => {
                      setCustomer(event.target.value);
                      setEdited((n) => n + 1);
                    }}
                  />
                </DocField>
                <DocField
                  name='posting'
                  label='Ngày hạch toán'
                  required
                  htmlFor='dev-posting'
                >
                  <LockedDate
                    id='dev-posting'
                    label='Ngày hạch toán'
                    value={posting}
                    onChange={setPosting}
                    unlocked={unlocked}
                    onUnlockedChange={(next) => {
                      setUnlocked(next);
                      if (!next) setPosting('2026-11-28');
                    }}
                    time={time}
                    onTimeChange={setTime}
                  />
                </DocField>
                <DocField
                  name='dueDate'
                  label='Hạn thanh toán'
                  htmlFor='dev-due'
                  error={invalid ? 'Trước ngày hạch toán' : undefined}
                >
                  <DatePicker
                    id='dev-due'
                    label='Hạn thanh toán'
                    value={due}
                    onChange={setDue}
                    clearable={false}
                    className={cn(
                      invalid && 'rounded-lg border border-destructive',
                    )}
                  />
                </DocField>
              </DocGrid>
            </div>
          }
          lines={
            <DocSection
              title='Mặt hàng'
              count={rows.length}
              action={<DocShortcuts />}
            >
              <DocLines<Row>
                mode='edit'
                rows={rows}
                columns={COLUMNS}
                addLabel='Thêm mặt hàng'
                addBlockedReason={blocked}
                openRowId={open}
                onOpenRowChange={setOpen}
                rowLabel={(_row, index) => `Mặt hàng ${index + 1}`}
                rowErrors={
                  invalid
                    ? { r2: 'Mặt hàng này chưa có tài khoản doanh thu' }
                    : undefined
                }
                onAdd={() =>
                  change((current) => [
                    ...current,
                    {
                      id: `r${Date.now()}`,
                      name: '',
                      unit: 'Cái',
                      qty: 1,
                      rate: 0,
                      pct: 0,
                    },
                  ])
                }
                onDuplicate={(row) =>
                  change((current) => [
                    ...current,
                    { ...row, id: `r${Date.now()}` },
                  ])
                }
                onRemove={(row) =>
                  change((current) => current.filter((r) => r.id !== row.id))
                }
                renderCell={(row, column, index) => {
                  const label = `${column.header} ${index + 1}`;
                  if (column.key === 'name')
                    return <LinkBox label={label} value={row.name} />;
                  if (column.key === 'qty')
                    return (
                      <span className='flex w-full items-center justify-end gap-1.5'>
                        <Input
                          aria-label={label}
                          data-doc-next
                          {...numberInputProps('decimal')}
                          className='w-14 text-right tabular-nums'
                          value={String(row.qty)}
                          onChange={(event) =>
                            edit(row.id, {
                              qty: Number(event.target.value) || 0,
                            })
                          }
                        />
                        <span className='text-xs text-muted-foreground'>
                          {row.unit}
                        </span>
                      </span>
                    );
                  if (column.key === 'rate')
                    return (
                      <Input
                        aria-label={label}
                        data-doc-next
                        {...numberInputProps('numeric')}
                        className='text-right tabular-nums'
                        value={money(row.rate)}
                        onChange={(event) =>
                          edit(row.id, {
                            rate:
                              Number(event.target.value.replace(/\D/gu, '')) ||
                              0,
                          })
                        }
                      />
                    );
                  if (column.key === 'pct')
                    return (
                      <Input
                        aria-label={label}
                        data-doc-next
                        {...numberInputProps(
                          'decimal',
                          index === rows.length - 1,
                        )}
                        className='text-right tabular-nums'
                        value={row.pct ? String(row.pct) : ''}
                        onChange={(event) =>
                          edit(row.id, { pct: Number(event.target.value) || 0 })
                        }
                      />
                    );
                  return money(lineTotal(row));
                }}
                renderDetails={(row) => [
                  {
                    key: 'description',
                    label: 'Mô tả',
                    kind: 'edit',
                    node: (
                      <DocField label='Mô tả' htmlFor={`desc-${row.id}`}>
                        <Input
                          id={`desc-${row.id}`}
                          placeholder='Thêm mô tả cho dòng này'
                        />
                      </DocField>
                    ),
                  },
                  {
                    key: 'account',
                    label: 'Tài khoản doanh thu',
                    kind: 'edit',
                    node: (
                      <DocField
                        name={row.id}
                        label='Tài khoản doanh thu'
                        required
                        htmlFor={`acc-${row.id}`}
                        error={
                          invalid && row.id === 'r2'
                            ? 'Chưa có tài khoản doanh thu'
                            : undefined
                        }
                      >
                        <LinkBox
                          id={`acc-${row.id}`}
                          label='Tài khoản doanh thu'
                          value={
                            invalid && row.id === 'r2'
                              ? ''
                              : '511 Doanh thu bán hàng'
                          }
                        />
                      </DocField>
                    ),
                  },
                  {
                    key: 'costCenter',
                    label: 'Trung tâm chi phí',
                    kind: 'edit',
                    node: (
                      <DocField
                        label='Trung tâm chi phí'
                        required
                        htmlFor={`cc-${row.id}`}
                      >
                        <LinkBox
                          id={`cc-${row.id}`}
                          label='Trung tâm chi phí'
                          value='Chính'
                        />
                      </DocField>
                    ),
                  },
                  {
                    key: 'tax',
                    label: 'Mẫu thuế mặt hàng',
                    kind: 'edit',
                    node: (
                      <DocField
                        label='Mẫu thuế mặt hàng'
                        htmlFor={`tx-${row.id}`}
                      >
                        <LinkBox
                          id={`tx-${row.id}`}
                          label='Mẫu thuế mặt hàng'
                          value='Thuế GTGT 10%'
                        />
                      </DocField>
                    ),
                  },
                  {
                    key: 'discount',
                    label: 'Chiết khấu (tiền)',
                    kind: 'info',
                    value: money((row.qty * row.rate * row.pct) / 100),
                  },
                  ...(row.pct
                    ? [
                        {
                          key: 'net',
                          label: 'Đơn giá thuần',
                          kind: 'info' as const,
                          value: `${money(row.rate * (1 - row.pct / 100))} sau chiết khấu ${row.pct}%`,
                        },
                      ]
                    : []),
                ]}
              />
            </DocSection>
          }
          totals={
            <DocTotals
              label='Tổng phải trả'
              total={money(total)}
              lines={[
                { key: 'goods', label: 'Tổng tiền hàng', value: money(goods) },
                { key: 'vat', label: 'Thuế GTGT 10%', value: money(tax) },
              ]}
              extra={
                <div className='grid gap-2'>
                  <p className='text-xs text-muted-foreground'>
                    Chiết khấu thêm cả hoá đơn
                  </p>
                  <div className='grid grid-cols-2 gap-2'>
                    <Input
                      aria-label='Chiết khấu thêm (%)'
                      placeholder='%'
                      inputMode='decimal'
                      className='text-right tabular-nums'
                      value={discount.pct}
                      onChange={(event) =>
                        setDiscount({ ...discount, pct: event.target.value })
                      }
                    />
                    <Input
                      aria-label='Chiết khấu thêm (VND)'
                      placeholder='VND'
                      inputMode='numeric'
                      className='text-right tabular-nums'
                      value={discount.amount}
                      onChange={(event) =>
                        setDiscount({ ...discount, amount: event.target.value })
                      }
                    />
                  </div>
                </div>
              }
              words='Hai mươi chín triệu tám trăm bảy mươi sáu nghìn đồng'
            />
          }
          after={
            <>
              <DocFold
                title='Thuế và phí'
                summary='Thuế GTGT 10%'
                defaultOpen={rows.length > 0 && !invalid}
              >
                <DocGrid>
                  <DocField label='Mẫu thuế bán' span={2} htmlFor='dev-taxt'>
                    <Input id='dev-taxt' defaultValue='Thuế GTGT 10%' />
                  </DocField>
                </DocGrid>
              </DocFold>
              <DocFold
                title='Điều khoản và trả trước'
                summary='Thanh toán 30 ngày'
              >
                <DocGrid>
                  <DocField label='Mẫu điều khoản' span={2} htmlFor='dev-terms'>
                    <Input id='dev-terms' defaultValue='Thanh toán 30 ngày' />
                  </DocField>
                </DocGrid>
              </DocFold>
              <DocFold
                title='Kế toán'
                summary='Phải thu 131, Trung tâm chi phí Chính'
                forceOpen={invalid}
              >
                <DocGrid>
                  <DocField
                    label='Tài khoản phải thu'
                    required
                    span={2}
                    htmlFor='dev-debit'
                  >
                    <Input
                      id='dev-debit'
                      defaultValue='131 Phải thu của khách hàng'
                    />
                  </DocField>
                  <DocField label='Trung tâm chi phí' span={2} htmlFor='dev-cc'>
                    <Input id='dev-cc' defaultValue='Chính' />
                  </DocField>
                </DocGrid>
              </DocFold>
              <DocFold title='Thông tin thêm' summary='Bảng giá chuẩn'>
                <DocGrid>
                  <DocField
                    label='Bảng giá bán'
                    required
                    span={2}
                    htmlFor='dev-pl'
                  >
                    <Input id='dev-pl' defaultValue='Bảng giá chuẩn' />
                  </DocField>
                </DocGrid>
              </DocFold>
            </>
          }
          bar={
            <DocBar
              total={{
                label: 'Tổng phải trả',
                value: money(total),
                onClick: () =>
                  document
                    .getElementById('doc-totals')
                    ?.scrollIntoView({ block: 'center' }),
              }}
              edited={edited}
              errors={errors.length}
              onNextError={() => {
                const first = errors[0];
                if (first) {
                  first.reveal?.();
                  document
                    .querySelector(`[data-doc-field="${first.field}"]`)
                    ?.scrollIntoView({ block: 'center' });
                }
              }}
              onDiscard={() => setEdited(0)}
              primary={{
                label: 'Lưu nháp',
                shortcut: 'Ctrl S',
                onSelect: () => setEdited(0),
              }}
              menu={[
                {
                  key: 'approve',
                  label: 'Lưu và duyệt',
                  shortcut: 'Ctrl Shift S',
                  onSelect: () => setEdited(0),
                },
                {
                  key: 'new',
                  label: 'Lưu và tạo mới',
                  onSelect: () => setEdited(0),
                },
              ]}
            />
          }
        />
      </div>
      <div className='mx-auto mt-3 flex max-w-[72rem] gap-2'>
        <Button variant='secondary' size='sm' onClick={() => setDialog('sm')}>
          sm
        </Button>
        <Button variant='secondary' size='sm' onClick={() => setDialog('md')}>
          md
        </Button>
        <Button variant='secondary' size='sm' onClick={() => setDialog('lg')}>
          lg
        </Button>
      </div>
      <Dialogs size={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

function Dialogs({
  size,
  onClose,
}: {
  readonly size: 'sm' | 'md' | 'lg' | null;
  readonly onClose: () => void;
}): ReactElement {
  return (
    <>
      <DocDialog
        open={size === 'sm'}
        onClose={onClose}
        size='sm'
        kind='Hoá đơn bán'
        title='Ghi sổ hoá đơn này?'
        note='Sau khi ghi, muốn sửa phải huỷ rồi nhân bản.'
        primary={{ label: 'Ghi sổ', onSelect: onClose }}
      >
        <p className='text-sm text-muted-foreground'>
          Hoá đơn HDB-2026-00003 sẽ được ghi vào sổ cái.
        </p>
      </DocDialog>
      <DocDialog
        open={size === 'md'}
        onClose={onClose}
        size='md'
        kind='Hoá đơn bán HDB-2026-00003'
        title='Ghi nhận thanh toán'
        note='Mở form đầy đủ'
        primary={{ label: 'Ghi nhận', onSelect: onClose }}
      >
        <div className='grid grid-cols-2 gap-x-4 gap-y-3.5'>
          <div className='col-span-2'>
            <DocField
              label='Số tiền'
              required
              htmlFor='pay-amount'
              sub='Còn nợ 23.985.000. Nhập ít hơn nếu trả một phần.'
            >
              <Input
                id='pay-amount'
                className='text-right tabular-nums'
                defaultValue='23.985.000'
              />
            </DocField>
          </div>
          <DocField label='Ngày hạch toán' required htmlFor='pay-date'>
            <DatePicker
              id='pay-date'
              label='Ngày hạch toán'
              value='2026-11-28'
              onChange={() => undefined}
              clearable={false}
            />
          </DocField>
          <DocField label='Hình thức thanh toán' htmlFor='pay-mode'>
            <Input id='pay-mode' defaultValue='Chuyển khoản' />
          </DocField>
          <div className='col-span-2'>
            <DocField label='Tiền vào tài khoản' required htmlFor='pay-acc'>
              <Input
                id='pay-acc'
                defaultValue='1121 Tiền gửi ngân hàng Vietcombank'
              />
            </DocField>
          </div>
          <DocField label='Số chứng từ ngân hàng' required htmlFor='pay-ref'>
            <Input id='pay-ref' defaultValue='0458' />
          </DocField>
          <DocField label='Ngày chứng từ' required htmlFor='pay-refdate'>
            <DatePicker
              id='pay-refdate'
              label='Ngày chứng từ'
              value='2026-11-28'
              onChange={() => undefined}
              clearable={false}
            />
          </DocField>
        </div>
      </DocDialog>
      <DocDialog
        open={size === 'lg'}
        onClose={onClose}
        size='lg'
        kind='Chứng từ thanh toán'
        title='Lấy chứng từ còn nợ'
        note='Đã chọn 2 chứng từ, còn nợ 63.985.000'
        primary={{ label: 'Lấy 2 chứng từ', onSelect: onClose }}
      >
        <div className='grid gap-3'>
          <div className='grid grid-cols-2 gap-3 @min-[40rem]:grid-cols-4'>
            <Input aria-label='Từ ngày' defaultValue='01/11/2026' />
            <Input aria-label='Đến ngày' defaultValue='30/11/2026' />
            <Input
              aria-label='Hạn trước ngày'
              defaultValue=''
              placeholder='Hạn trước ngày'
            />
            <Input
              aria-label='Còn nợ từ'
              defaultValue=''
              placeholder='Còn nợ từ'
            />
          </div>
          <p className='text-sm text-muted-foreground'>
            HDB-2026-00003, HDB-2026-00007, HDB-2026-00011
          </p>
        </div>
      </DocDialog>
    </>
  );
}
