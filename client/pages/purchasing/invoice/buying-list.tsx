import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Landmark, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { DocField } from '#components/document-form';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { cn } from 'cn';

import type { FieldKit } from '../../accounting/invoices/doc-fields.js';
import { documentPath } from '../reports/model.js';
import type { CashDetail } from './buying-list-model.js';

/**
 * Bảng kê thu mua on the purchase invoice form (mockups/mua-hang/hoa-don.html, states `bang-ke` and `bang-ke-tien-mat`; the
 * rules in docs/design/mua-hang-ui.md 13). A sheet is a purchase invoice of kind `buyingList`: the same form with the seller's
 * four fields and the place of buying in place of the supplier's bill, no tax and no terms.
 */

/** What `GET purchasing/buyingLists/sellers` answers for one seller. */
export interface Seller {
  readonly id: string;
  readonly name: string;
  readonly address: string | null;
  readonly phone: string | null;
  readonly buyingPlace: string | null;
  readonly idNumber?: string | null;
  readonly timesBought: number;
  readonly lastBought: string | null;
}

interface SellersAnswer {
  readonly data: {
    readonly items: readonly Seller[];
    readonly canSeeIdentity: boolean;
    readonly canCreate: boolean;
  };
}

const SELLERS = 'purchasing/buyingLists/sellers';

/** The day as dd/mm/yyyy. */
const day = (value: string | null | undefined): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
};

/** The seller: a name to type or one already known to pick; a known one fills the other three fields and the place. */
export function SellerField({
  kit,
  idPrefix,
  patch,
  error,
}: {
  readonly kit: FieldKit;
  readonly idPrefix: string;
  /** Sets several values in one change. */
  readonly patch: (values: Readonly<Record<string, string>>) => void;
  readonly error?: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const values = kit.values;
  const name = values.sellerName ?? '';
  const supplier = values.supplier ?? '';
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<readonly Seller[]>([]);
  const [known, setKnown] = useState<Seller>();
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = `${idPrefix}-seller`;

  // The suggestions follow the typing after a short pause.
  useEffect(() => {
    if (!open) return;
    let live = true;
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void api
        .request<SellersAnswer>({
          path: `${SELLERS}?${new URLSearchParams({ search: name, limit: '8' })}`,
        })
        .then((reply) => {
          if (live) setFound(reply.data.items);
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      live = false;
      clearTimeout(timerRef.current);
    };
  }, [api, name, open]);

  // A saved sheet (or one picked earlier) says how often this seller was bought from.
  useEffect(() => {
    if (!supplier || known?.id === supplier) return;
    let live = true;
    void api
      .request<SellersAnswer>({
        path: `${SELLERS}?${new URLSearchParams({ search: name, limit: '20' })}`,
      })
      .then((reply) => {
        if (!live) return;
        setKnown(reply.data.items.find((one) => one.id === supplier));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // The lookup runs when the supplier changes, not at every letter of the name.
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
  }, [api, supplier]);

  const pick = (seller: Seller): void => {
    setKnown(seller);
    setOpen(false);
    patch({
      supplier: seller.id,
      sellerName: seller.name,
      sellerAddress: seller.address ?? '',
      sellerPhone: seller.phone ?? '',
      sellerIdNumber: seller.idNumber ?? '',
      ...(seller.buyingPlace ? { buyingPlace: seller.buyingPlace } : {}),
    });
  };
  const label = t('purchasingScreens.invoice.buyingList.seller');
  const knownNow = supplier && known?.id === supplier ? known : undefined;
  const hint = supplier
    ? knownNow && knownNow.timesBought > 0
      ? t('purchasingScreens.invoice.buyingList.sellerKnown', {
          count: knownNow.timesBought,
          date: day(knownNow.lastBought),
        })
      : undefined
    : name.trim()
      ? t('purchasingScreens.invoice.buyingList.sellerNew')
      : undefined;

  return (
    <div data-band-wide>
      <DocField
        name='sellerName'
        label={label}
        required
        htmlFor={id}
        error={error}
        hint={hint}
      >
        <div className='relative'>
          <Input
            id={id}
            value={name}
            autoComplete='off'
            role='combobox'
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-invalid={Boolean(error)}
            placeholder={t(
              'purchasingScreens.invoice.buyingList.sellerPlaceholder',
            )}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onChange={(event) => {
              setOpen(true);
              // Another name is another person: the known seller is let go, and the sheet makes a new one on save.
              patch({
                sellerName: event.target.value,
                ...(supplier ? { supplier: '' } : {}),
              });
            }}
          />
          {open && found.length ? (
            <ul
              id={`${id}-list`}
              role='listbox'
              aria-label={t('purchasingScreens.invoice.buyingList.sellerPick')}
              className='absolute z-30 mt-1 max-h-64 w-full min-w-56 overflow-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md'
            >
              {found.map((seller) => (
                <li key={seller.id} role='option' aria-selected={false}>
                  <button
                    type='button'
                    // The input keeps the focus until the choice is made, so its blur does not close the list first.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(seller)}
                    className='flex min-h-8 w-full flex-col items-start rounded-md px-2 py-1 text-left text-sm hover:bg-muted pointer-coarse:min-h-11'
                  >
                    <span className='w-full truncate'>{seller.name}</span>
                    <span className='w-full truncate text-xs text-muted-foreground'>
                      {[
                        seller.address,
                        t('purchasingScreens.invoice.buyingList.sellerKnown', {
                          count: seller.timesBought,
                          date: day(seller.lastBought),
                        }),
                      ]
                        .filter(Boolean)
                        .join('. ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </DocField>
    </div>
  );
}

/** The second row of the head: address, identity number, phone, the place (mock). */
export function SellerFacts({
  kit,
  className,
}: {
  readonly kit: FieldKit;
  readonly className?: string;
}): ReactElement {
  return (
    <>
      <div data-band-wide className={cn(className)}>
        {kit.head('sellerAddress')}
      </div>
      {kit.field('sellerIdNumber') ? (
        <div>{kit.head('sellerIdNumber')}</div>
      ) : null}
      <div>{kit.head('sellerPhone')}</div>
      <div>{kit.head('buyingPlace')}</div>
    </>
  );
}

/**
 * The reminder for cash from 5,000,000 to one seller in one day (mock `bang-ke-tien-mat`): a strip above the lines that
 * names the seller, the day's total and each other document of the day (opening it), with the button that moves the payment
 * to a bank account. Only about corporate income tax: nothing is refused. Without the price group the server sends no
 * figures and the strip says the rule alone.
 */
export function CashWarning({
  detail,
  money,
  bank,
  onBank,
}: {
  readonly detail: CashDetail | null;
  readonly money: (value: number) => string;
  /** The first bank account the person may pay from, if any. */
  readonly bank: string | undefined;
  readonly onBank: (source: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const key = 'purchasingScreens.invoice.buyingList';
  const parts: ReactNode[] = [];
  for (const other of detail?.others ?? [])
    parts.push(
      <span key={other.id}>
        {t(`${key}.cashPart`, { amount: money(other.amount) })}{' '}
        <Link
          to={documentPath('purchaseInvoice', other.id) ?? '#'}
          className='font-medium text-primary underline-offset-2 hover:underline'
        >
          {other.number}
        </Link>
      </span>,
    );
  if (detail?.costs)
    parts.push(
      <span key='costs'>
        {t(`${key}.cashCosts`, { amount: money(detail.costs) })}
      </span>,
    );
  const listed = parts.flatMap((part, index) =>
    index === 0 ? [part] : [', ', part],
  );
  return (
    <div
      role='alert'
      data-slot='buying-list-cash-warning'
      // The approved mock names this sheet's own sum in the sentence as well as in "Trả người bán": a deliberate repeat.
      data-ui-audit-skip
      className='flex flex-wrap items-start gap-3 rounded-lg border border-tone-amber/40 bg-tone-amber-surface px-4 py-3 text-sm text-foreground'
    >
      <TriangleAlert
        aria-hidden
        className='mt-0.5 size-4 shrink-0 text-tone-amber-foreground'
      />
      <div className='min-w-0 flex-1 basis-60 space-y-0.5'>
        <p className='font-semibold'>
          {detail
            ? t(`${key}.cashTitle`, {
                seller: detail.seller,
                total: money(detail.dayTotal),
              })
            : t(`${key}.cashWarningTitle`)}
        </p>
        {detail ? (
          <p>
            {t(`${key}.cashWhole`)} {listed}
            {listed.length ? ` ${t(`${key}.cashAnd`)} ` : ''}
            {t(`${key}.cashThis`, { amount: money(detail.thisAmount) })}{' '}
            {t(`${key}.cashLaw`)}
          </p>
        ) : (
          <p>{t(`${key}.cashLaw`)}</p>
        )}
      </div>
      {bank ? (
        <Button
          type='button'
          className='shrink-0 pointer-coarse:min-h-11 max-sm:w-full'
          onClick={() => onBank(bank)}
        >
          <Landmark aria-hidden />
          {t(`${key}.cashBank`)}
        </Button>
      ) : null}
    </div>
  );
}

/** The reason a sheet cannot be made, worded by the screen from the server's code (never the server's English). */
export function LockedNote({
  reason,
}: {
  readonly reason: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Alert variant='destructive' data-slot='buying-list-locked'>
      <AlertTitle>
        {t('purchasingScreens.invoice.buyingList.locked')}
      </AlertTitle>
      <AlertDescription>
        {t(`docs.errors.${reason}`, {
          defaultValue: t('purchasingScreens.invoice.buyingList.lockedOther'),
        })}
      </AlertDescription>
    </Alert>
  );
}

/** A line of the sheet's side column: label and figure. */
export function NoTaxNote(): ReactNode {
  const { t } = useTranslation();
  return (
    <p className='text-xs text-muted-foreground'>
      {t('purchasingScreens.invoice.buyingList.noTax')}
    </p>
  );
}
