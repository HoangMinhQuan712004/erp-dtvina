import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CheckIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { Button } from '#components/ui/button';
import {
  DOCUMENT_TYPE_ROUTES,
  resolveDocumentLinks,
} from '#lib/document-links';
import { cn } from 'cn';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import {
  SETUP_PATH,
  type SetupGuideItems,
  type SetupStatus,
} from './use-setup.js';

/** The two pages the list opens that are not a document type's own list. */
const OWN_ROUTES = [
  { type: 'openingInvoices', title: '', list: 'accountingOpeningInvoices' },
  { type: 'userCreate', title: '', list: 'settingsUserCreate' },
];

interface Step {
  readonly key: 'bank' | 'parties' | 'stock' | 'opening' | 'users';
  readonly done: boolean;
  readonly links: readonly {
    readonly label: string;
    readonly to: string | undefined;
  }[];
}

function setupSteps(
  items: SetupGuideItems,
  path: (type: string) => string | undefined,
  newJournal: string | undefined,
): readonly Step[] {
  return [
    {
      key: 'bank',
      done: items.bankAccount,
      links: [{ label: 'homeSetup.links.bank', to: path('bankAccount') }],
    },
    {
      key: 'parties',
      done: items.customers && items.suppliers,
      links: [
        { label: 'homeSetup.links.customers', to: path('customer') },
        { label: 'homeSetup.links.suppliers', to: path('supplier') },
      ],
    },
    {
      key: 'stock',
      done: items.warehouses && items.items,
      links: [
        { label: 'homeSetup.links.warehouses', to: path('warehouse') },
        { label: 'homeSetup.links.items', to: path('item') },
      ],
    },
    {
      key: 'opening',
      done: items.openingBalances,
      links: [
        {
          label: 'homeSetup.links.openingInvoices',
          to: path('openingInvoices'),
        },
        {
          label: 'homeSetup.links.openingJournal',
          to: newJournal && `${newJournal}?voucherType=openingEntry`,
        },
      ],
    },
    {
      key: 'users',
      done: items.users,
      links: [{ label: 'homeSetup.links.users', to: path('userCreate') }],
    },
  ];
}

/**
 * "Bắt đầu sử dụng": the five things to do after the declaration. A line ticks itself once its data exists; the block goes
 * when all five are done, or for everyone and for good with "Ẩn". A page the viewer may not open has no button.
 */
export function SetupGuide({
  status,
  items,
  onChange,
}: {
  readonly status: SetupStatus;
  readonly items: SetupGuideItems;
  readonly onChange: (status: SetupStatus) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const [hiding, setHiding] = useState(false);
  const links = useMemo(
    () =>
      resolveDocumentLinks(routes, denied, routeKey, [
        ...DOCUMENT_TYPE_ROUTES,
        ...OWN_ROUTES,
      ]),
    [routes, denied],
  );
  const steps = setupSteps(
    items,
    (type) => links.listPath(type),
    links.creates.find((create) => create.type === 'journalEntry')?.path,
  );
  const done = steps.filter((step) => step.done).length;

  async function hide(): Promise<void> {
    setHiding(true);
    try {
      await api.request({ path: `${SETUP_PATH}/hideGuide`, method: 'POST' });
      onChange({ ...status, guide: { hidden: true, items: null } });
    } catch {
      setHiding(false);
      toaster.show({ type: 'error', title: t('homeSetup.guide.hideFailed') });
    }
  }

  return (
    <section
      data-slot='home-setup-guide'
      aria-labelledby='home-setup-guide-title'
      className='rounded-xl border border-border bg-card'
    >
      <div className='flex items-center gap-3 border-b border-border px-4 py-3 sm:px-5'>
        <div className='min-w-0 flex-1'>
          <h2
            id='home-setup-guide-title'
            className='font-heading text-base font-semibold'
          >
            {t('homeSetup.guide.title')}
          </h2>
          <p className='text-sm text-muted-foreground'>
            {t('homeSetup.guide.progress', { done, total: steps.length })}
          </p>
        </div>
        <Button
          variant='ghost'
          size='sm'
          className='pointer-coarse:h-11'
          disabled={hiding}
          onClick={() => void hide()}
        >
          {t('homeSetup.guide.hide')}
        </Button>
      </div>
      <ul className='divide-y divide-border'>
        {steps.map((step) => (
          <li
            key={step.key}
            data-step={step.key}
            data-done={step.done}
            className='flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:gap-6'
          >
            <div className='flex min-w-0 flex-1 items-start gap-3'>
              <span
                role='img'
                aria-label={t(
                  step.done
                    ? 'homeSetup.guide.done'
                    : 'homeSetup.guide.notDone',
                )}
                className={cn(
                  'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2',
                  step.done
                    ? 'border-(--status-success) bg-(--status-success) text-background'
                    : 'border-input',
                )}
              >
                {step.done ? (
                  <CheckIcon aria-hidden className='size-3' strokeWidth={3} />
                ) : null}
              </span>
              <div className='min-w-0'>
                <h3 className='text-sm font-medium'>
                  {t(`homeSetup.steps.${step.key}.title`)}
                </h3>
                <p className='max-w-prose text-sm text-muted-foreground'>
                  {t(`homeSetup.steps.${step.key}.text`)}
                </p>
              </div>
            </div>
            <div className='flex flex-wrap gap-2 pl-8 lg:shrink-0 lg:justify-end lg:pl-0'>
              {step.links.map((link) =>
                link.to ? (
                  <Button
                    key={link.label}
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:h-11'
                    nativeButton={false}
                    render={<Link to={link.to} />}
                  >
                    {t(link.label)}
                  </Button>
                ) : null,
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
