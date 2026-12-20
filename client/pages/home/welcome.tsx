import { useTranslation } from '@nocobase/i18n/client';
import {
  BoxesIcon,
  ChevronRightIcon,
  FileTextIcon,
  LandmarkIcon,
  PackageIcon,
  ReceiptTextIcon,
  UsersIcon,
  WarehouseIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Skeleton } from '#components/ui/skeleton';
import { moduleByKey } from '#lib/module-map';

import { BlockError, Line, Tile } from './block.js';
import { useFailedAt } from './hooks.js';
import { useFormats } from './format.js';
import { useHomeLinks } from './links.js';
import type { Welcome } from './model.js';
import { useFeatures } from '#lib/features';

import { closedBy } from '../../../server/features/closed.js';
import type { FeatureKey } from '../../../server/features/manifest.js';

/** An icon for each page `WELCOME_PAGES` (server/accounting/home-people.ts) can list; anything else is a sheet. */
const PAGE_ICON: Readonly<Record<string, LucideIcon>> = {
  customer: UsersIcon,
  supplier: UsersIcon,
  customerGroup: UsersIcon,
  supplierGroup: UsersIcon,
  salesInvoice: ReceiptTextIcon,
  purchaseInvoice: ReceiptTextIcon,
  paymentEntry: WalletIcon,
  journalEntry: FileTextIcon,
  account: LandmarkIcon,
  bankAccount: LandmarkIcon,
  item: PackageIcon,
  itemGroup: BoxesIcon,
  warehouse: WarehouseIcon,
  asset: BoxesIcon,
};

/** The modules a catalog that stays open is moved to when its own is switched off, in the order they are tried. */
const SHARED_HOMES: readonly FeatureKey[] = [
  'purchasing',
  'stock',
  'sales',
  'accounting',
];

/**
 * A catalog shared by several modules (Bảng giá, Chứng từ thanh toán, Tài khoản ngân hàng) stands under a module that is
 * on: with Kế toán and Bán hàng off it is Mua hàng's, never a group named after a part the person cannot open. A line
 * with no page to open is left out, so every line that is shown can be pressed.
 */
function sharedUnderOpenModule(
  modules: Welcome['modules'],
  isClosed: (key: FeatureKey) => boolean,
  opens: (type: string) => boolean,
): Welcome['modules'] {
  const target = SHARED_HOMES.find((key) => !isClosed(key));
  const kept = modules.map((entry) => ({
    ...entry,
    pages:
      target && isClosed(entry.module as FeatureKey) ? [] : entry.pages,
  }));
  const moved = modules
    .filter((entry) => target && isClosed(entry.module as FeatureKey))
    .flatMap((entry) => entry.pages);
  const out = kept.map((entry) =>
    entry.module === target
      ? { ...entry, pages: [...entry.pages, ...moved] }
      : entry,
  );
  if (target && moved.length && !out.some((entry) => entry.module === target))
    out.push({ module: target as Welcome['modules'][number]['module'], pages: moved });
  return out
    .map((entry) => ({
      ...entry,
      pages: entry.pages.filter((page) => opens(page.type)),
    }))
    .filter((entry) => entry.pages.length > 0);
}

/** The read of `accounting/homeWelcome`. */
export interface WelcomeRead {
  readonly data: { readonly data: Welcome } | undefined;
  readonly error: unknown;
  readonly reload: () => void | Promise<unknown>;
}

/**
 * "Phân hệ của bạn" (a person with no work yet): each module the person may open, with up to four pages and how many
 * records they can see on each (what their role and record scope open, nothing more). A page the person has no list to open
 * (not allowed, or its module is off) is not listed: every line shown is a link. No report is listed here that the
 * application does not have.
 */
export function HomeWelcome({
  read,
  role,
}: {
  readonly read: WelcomeRead;
  /** The person's role, when the page knows it. */
  readonly role?: string;
}): ReactElement {
  const { t } = useTranslation();
  const links = useHomeLinks();
  // A page of a switched-off part is left out, and a module with nothing left with it.
  const { answer } = useFeatures();
  const shut = closedBy(new Set(answer.disabled));
  const closed = shut.types;
  const formats = useFormats();
  const failedAt = useFailedAt(Boolean(read.error) && !read.data);
  const title = t('homeDashboard.welcome.title');
  const modules = read.data
    ? sharedUnderOpenModule(
        read.data.data.modules.map((entry) => ({
          ...entry,
          pages: entry.pages.filter((page) => !closed.has(page.type)),
        })),
        (key) => shut.has(key),
        (type) => Boolean(links.listPath(type)),
      )
    : undefined;
  if (!modules)
    return read.error ? (
      <BlockError
        title={t('homeDashboard.welcome.failed')}
        at={failedAt}
        onRetry={() => void read.reload()}
      />
    ) : (
      <section
        data-slot='home-welcome'
        aria-busy
        aria-label={title}
        className='rounded-xl border bg-card p-5'
      >
        <div className='mb-3 flex flex-wrap items-baseline gap-x-3'>
          <h2 className='font-heading text-20 font-semibold'>
            <Line className='w-48' />
          </h2>
        </div>
        <div className='grid gap-6 min-[760px]:grid-cols-2'>
          <Skeleton className='h-36' />
          <Skeleton className='h-36' />
        </div>
      </section>
    );
  return (
    <section
      data-slot='home-welcome'
      aria-label={title}
      className='min-w-0 rounded-xl border bg-card p-5'
    >
      <div className='mb-3 flex flex-wrap items-baseline gap-x-3'>
        <h2 className='font-heading text-20 font-semibold'>{title}</h2>
        {role ? (
          <p className='text-sm text-muted-foreground'>
            {t('homeDashboard.welcome.role', { role })}
          </p>
        ) : null}
      </div>
      <div className='grid gap-x-8 gap-y-6 min-[760px]:grid-cols-2'>
        {modules.map(({ module, pages }) => {
          const definition = moduleByKey(module);
          const Icon = definition.icon;
          return (
            <div key={module} data-module={module} className='min-w-0'>
              <h3 className='flex items-center gap-2 border-b pb-2 text-sm font-semibold'>
                <Tile icon={Icon} size='sm' />
                {t(definition.title)}
              </h3>
              <ul>
                {pages.map((page) => {
                  const to = links.listPath(page.type);
                  const PageIcon = PAGE_ICON[page.type] ?? FileTextIcon;
                  const noun = t(`homeDashboard.welcome.unit.${page.type}`, {
                    defaultValue: '',
                  });
                  const row = (
                    <>
                      <PageIcon
                        aria-hidden
                        className='size-4 shrink-0 text-muted-foreground'
                      />
                      <span className='min-w-0 flex-1 truncate'>
                        {t(page.title)}
                      </span>
                      <span className='text-xs text-muted-foreground tabular-nums'>
                        <span>
                          {formats.number.format(page.count)}
                          {page.capped ? '+' : ''}
                        </span>
                        {noun ? <span>{` ${noun}`}</span> : null}
                      </span>
                      {to ? (
                        <ChevronRightIcon
                          aria-hidden
                          className='size-4 text-muted-foreground'
                        />
                      ) : null}
                    </>
                  );
                  return (
                    <li key={page.type}>
                      {to ? (
                        <Link
                          to={to}
                          className='flex min-h-8 pointer-coarse:min-h-11 items-center gap-3 rounded-md px-1 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
                        >
                          {row}
                        </Link>
                      ) : (
                        <div className='flex min-h-8 pointer-coarse:min-h-11 items-center gap-3 px-1 text-sm'>
                          {row}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
