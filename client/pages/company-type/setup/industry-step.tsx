import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowRightIcon,
  BanknoteIcon,
  CheckIcon,
  FactoryIcon,
  HammerIcon,
  HandshakeIcon,
  HardHatIcon,
  PackageCheckIcon,
  PencilRulerIcon,
  ShoppingBasketIcon,
  ShoppingCartIcon,
  StoreIcon,
  TimerIcon,
  TruckIcon,
  UsersIcon,
  WarehouseIcon,
  CalculatorIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  FileTextIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { TONE_CLASSES } from '#components/tone';
import type { Industry } from '../../../../server/company-type/presets.js';

import { ModuleTile } from './controls.js';
import { WizardFrame } from './frame.js';
import { MODULE_ICON } from './module-icons.js';
import {
  MODULE_TONE,
  modulesOf,
  offeredIndustries,
  type Draft,
} from './model.js';

const INDUSTRY_ICON: Readonly<Record<Industry, LucideIcon>> = {
  trade: StoreIcon,
  service: HandshakeIcon,
  manufacturing: FactoryIcon,
  construction: HardHatIcon,
};
/** The five things an industry does, in order: an icon for each (the words are `companySetup.industry.flow.<industry>`). */
const FLOW_ICONS: Readonly<Record<Industry, readonly LucideIcon[]>> = {
  trade: [TruckIcon, WarehouseIcon, ShoppingCartIcon, PackageCheckIcon, BanknoteIcon],
  service: [FileTextIcon, HandshakeIcon, UsersIcon, TimerIcon, BanknoteIcon],
  manufacturing: [
    ClipboardListIcon,
    CalculatorIcon,
    ShoppingBasketIcon,
    FactoryIcon,
    PackageCheckIcon,
  ],
  construction: [
    PencilRulerIcon,
    ShoppingBasketIcon,
    HammerIcon,
    ClipboardCheckIcon,
    BanknoteIcon,
  ],
};


/** Step 1: the industries the company works in. Only the industries whose modules are all built are shown. */
export function IndustryStep({
  draft,
  onChange,
  onNext,
}: {
  readonly draft: Draft;
  readonly onChange: (industries: readonly Industry[]) => void;
  readonly onNext: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const offered = offeredIndustries();
  const needs = modulesOf(draft.industries);
  const toggle = (key: Industry): void =>
    onChange(
      draft.industries.includes(key)
        ? draft.industries.filter((item) => item !== key)
        : offered.filter((item) => item === key || draft.industries.includes(item)),
    );
  return (
    <WizardFrame
      at={0}
      foot={
        <>
          <div className='flex min-h-8 flex-1 flex-wrap items-center gap-x-4 gap-y-2 text-sm'>
            {needs.length ? (
              <>
                <span className='text-muted-foreground'>
                  {t('companySetup.industry.willHave')}
                </span>
                {needs.map((key) => (
                  <span key={key} className='flex items-center gap-2 font-medium'>
                    <ModuleTile icon={MODULE_ICON[key]} tone={MODULE_TONE[key]} size='sm' />
                    {t(`companySetup.modules.${key}`)}
                  </span>
                ))}
              </>
            ) : (
              <span className='text-muted-foreground'>
                {t('companySetup.industry.pickOne')}
              </span>
            )}
          </div>
          <Button
            type='button'
            disabled={!draft.industries.length}
            onClick={onNext}
            className='w-full sm:w-auto'
          >
            {t('companySetup.nav.next')}
            <ArrowRightIcon aria-hidden />
          </Button>
        </>
      }
    >
      <h1
        id='company-setup-title'
        className='font-heading text-xl font-semibold tracking-tight'
      >
        {t('companySetup.industry.heading')}
      </h1>
      <p className='mt-1 text-sm text-muted-foreground'>
        {t('companySetup.industry.intro')}
      </p>
      <div
        role='group'
        aria-label={t('companySetup.industry.heading')}
        className='mt-6 grid gap-4 md:grid-cols-2'
      >
        {offered.map((key) => {
          const on = draft.industries.includes(key);
          const Icon = INDUSTRY_ICON[key];
          const flow = t(`companySetup.industry.flow.${key}`, {
            returnObjects: true,
          }) as unknown as string[];
          return (
            <button
              key={key}
              type='button'
              role='checkbox'
              aria-checked={on}
              onClick={() => toggle(key)}
              className={cn(
                'grid gap-4 rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50',
                on ? 'border-2 border-primary p-[calc(1rem-1px)]' : 'border-border',
              )}
            >
              <span className='flex items-start gap-3'>
                <span
                  aria-hidden
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4',
                    on ? TONE_CLASSES.blue.soft : TONE_CLASSES.slate.soft,
                  )}
                >
                  <Icon />
                </span>
                <span className='grid min-w-0 flex-1'>
                  <b className='text-base font-semibold'>
                    {t(`companySetup.industry.names.${key}`)}
                  </b>
                  <span className='text-13 text-muted-foreground'>
                    {t(`companySetup.industry.examples.${key}`)}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-[4px] border',
                    on
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-input',
                  )}
                >
                  {on ? <CheckIcon className='size-3.5' /> : null}
                </span>
              </span>
              <span className='grid grid-cols-5 items-start'>
                {FLOW_ICONS[key].map((FlowIcon, index) => (
                  <span
                    key={flow[index]}
                    className='relative grid justify-items-center gap-1.5 px-0.5 text-center text-xs'
                  >
                    {index ? (
                      <span
                        aria-hidden
                        className='absolute top-[18px] right-1/2 left-[-50%] h-px bg-border'
                      />
                    ) : null}
                    <span
                      aria-hidden
                      className={cn(
                        'relative flex size-9 items-center justify-center rounded-lg [&_svg]:size-4',
                        TONE_CLASSES.slate.soft,
                      )}
                    >
                      <FlowIcon />
                    </span>
                    <span className='text-balance'>{flow[index]}</span>
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </WizardFrame>
  );
}
