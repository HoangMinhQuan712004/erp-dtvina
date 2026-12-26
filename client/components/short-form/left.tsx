/** The blocks of the left column of a short form, always in this order: party, big amount, facts, switches. */
import { useTranslation } from '@nocobase/i18n/client';
import { Box, Building2, ChevronRight, UserRound, X } from 'lucide-react';
import { Children, useId, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';
import { Link } from 'react-router';

import { initialsOf } from '#components/person-initials';
import { TONE_CLASSES, toneOf } from '#components/tone';
import { Switch } from '#components/ui/switch';

/** "Công ty TNHH Nhựa Đại Phát" is ĐP: the application's one rule for initials. */
// eslint-disable-next-line react-refresh/only-export-components -- tested beside the card it feeds
export { initialsOf };

/** Who the document is with (or what it starts from): a coloured tile, the label, the name in two lines at most, a sub-line. */
export function ShortParty({
  field,
  label,
  required = false,
  id,
  name,
  control,
  sub,
  onClear,
  clearLabel,
  error,
  children,
  to,
}: {
  /** A read card: its profile. The whole card opens it. */
  readonly to?: string;
  /** The `data-doc-field` the error strip scrolls to. */
  readonly field?: string;
  readonly label: ReactNode;
  readonly required?: boolean;
  /** Stable id of the party, for its colour. */
  readonly id?: string;
  /** The party's name, for the initials. */
  readonly name?: string;
  /** The picker; left out, `name` is shown as text. */
  readonly control?: ReactNode;
  readonly sub?: ReactNode;
  /** Takes off what was chosen (the source of a return). */
  readonly onClear?: () => void;
  readonly clearLabel?: string;
  readonly error?: ReactNode;
  /** Under a rule: the credit bar, the linked documents (`ShortLinks`). */
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const initials = name ? initialsOf(name) : '';
  const EmptyIcon =
    field === 'customer' ? UserRound : field === 'supplier' ? Building2 : Box;
  return (
    <section
      data-short-party
      data-short-opens={to ? true : undefined}
      data-doc-field={field}
      data-invalid={error ? true : undefined}
    >
      <div data-short-party-head>
        <span
          aria-hidden
          data-short-avatar
          data-empty={!initials || undefined}
          className={cn(initials && TONE_CLASSES[toneOf(id || name!)].soft)}
        >
          {initials || <EmptyIcon />}
        </span>
        <div data-short-party-text>
          <span data-short-label>
            {label}
            {required ? <span data-short-star>{'\u00a0*'}</span> : null}
          </span>
          <div data-short-party-name>
            {control ??
              (to ? (
                <Link to={to} data-short-party-plain data-short-party-open>
                  {name}
                </Link>
              ) : (
                <span data-short-party-plain>{name}</span>
              ))}
          </div>
          {sub ? <span data-short-sub>{sub}</span> : null}
        </div>
        {to ? <ChevronRight aria-hidden data-short-party-arrow /> : null}
        {onClear ? (
          <button
            type='button'
            data-short-clear
            aria-label={clearLabel ?? t('shortForms.frame.clear')}
            onClick={onClear}
          >
            <X aria-hidden />
          </button>
        ) : null}
      </div>
      {error ? <p data-short-error>{error}</p> : null}
      {/* Several links that all turned out absent draw no rule. */}
      {Children.toArray(children).length ? (
        <div data-short-party-extra>{children}</div>
      ) : null}
    </section>
  );
}

/** What a customer owes against the limit, under the rule of the party card. Draw none for a customer with no limit. */
export function ShortCredit({
  label,
  used,
  limit,
  adds = 0,
  unbilled = 0,
  owed,
  money,
}: {
  readonly label: ReactNode;
  /** Owed with this document. */
  readonly used: number;
  readonly limit: number;
  /** The part of `used` this document adds: drawn in the primary colour. */
  readonly adds?: number;
  /** The part of `used` that is ordered or delivered and not yet invoiced: said in a small line. */
  readonly unbilled?: number;
  /** The figure written, when it is the confirmed debt alone and not `used`. */
  readonly owed?: number;
  readonly money: (value: number) => string;
}): ReactElement {
  const { t } = useTranslation();
  const share = (value: number): number =>
    limit > 0 ? Math.min(100, Math.max(0, (value / limit) * 100)) : 0;
  return (
    <div data-short-credit data-slot='credit-usage'>
      <div data-short-link>
        {/* Below zero the customer has paid ahead: said so, with no minus. */}
        <span>
          {(owed ?? used) < 0 ? t('shortForms.frame.creditOver') : label}
        </span>
        <b>{money(Math.abs(owed ?? used))}</b>
      </div>
      {unbilled > 0 ? (
        <div data-short-link data-short-unbilled>
          {owed === undefined ? (
            <span>
              {t('shortForms.frame.unbilledIn', { amount: money(unbilled) })}
            </span>
          ) : (
            <>
              <span>{t('shortForms.frame.unbilled')}</span>
              <b>{money(unbilled)}</b>
            </>
          )}
        </div>
      ) : null}
      {/* A card that writes the confirmed debt alone also says what this paper adds, so the figures add up (#316). */}
      {owed !== undefined && adds > 0 ? (
        <div data-short-link>
          <span>{t('shortForms.frame.thisOrder')}</span>
          <b>{money(adds)}</b>
        </div>
      ) : null}
      <div
        data-short-meter
        role='progressbar'
        aria-label={typeof label === 'string' ? label : undefined}
        aria-valuenow={Math.round(share(used))}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: `${share(used - adds)}%` }} />
        <i
          data-adds
          style={{ width: `${share(used) - share(used - adds)}%` }}
        />
      </div>
      <div data-short-link>
        <span>{t('sales.screens.credit.limit')}</span>
        <b>{money(limit)}</b>
      </div>
      {used > limit ? (
        <div data-short-link className='font-semibold text-destructive'>
          <span className='text-destructive!'>
            {t('sales.screens.credit.passed')}
          </span>
          <b className='text-destructive!'>{money(used - limit)}</b>
        </div>
      ) : (
        <div data-short-link>
          <span>{t('shortForms.frame.creditLeft')}</span>
          <b>{money(limit - used)}</b>
        </div>
      )}
    </div>
  );
}

/** "Hoá đơn mua  HDM-2026-00012": one fact of the party card. */
export function ShortLink({
  label,
  children,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div data-short-link>
      <span>{label}</span>
      <b>{children}</b>
    </div>
  );
}

/** The block of 46px rows. */
export function ShortFacts({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return <div data-short-facts>{children}</div>;
}

/**
 * One fact: the label 122px at the left, the control (bare, styled by the frame) filling the rest. `secondary` rows fold
 * behind `ShortMore` on a phone.
 */
export function ShortFact({
  name,
  label,
  htmlFor,
  required = false,
  error,
  secondary = false,
  children,
}: {
  readonly name?: string;
  readonly label: ReactNode;
  readonly htmlFor?: string;
  readonly required?: boolean;
  readonly error?: ReactNode;
  readonly secondary?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const own = useId();
  return (
    <div
      data-short-fact
      data-slot='doc-field'
      data-doc-field={name}
      data-invalid={error ? true : undefined}
      data-secondary={secondary || undefined}
    >
      <label
        htmlFor={htmlFor ?? own}
        title={typeof label === 'string' ? label : undefined}
        data-short-info-label
      >
        {label}
        {required ? <span data-short-star>{'\u00a0*'}</span> : null}
      </label>
      <div data-short-fact-value>{children}</div>
      {error ? (
        <p data-short-error id={htmlFor ? `${htmlFor}-error` : undefined}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A block of switches ("Nhập kho luôn" and what it asks when on). */
export function ShortSwitch({
  label,
  checked,
  onCheckedChange,
  disabled,
  title,
  children,
}: {
  /** What the switch does, said on hover. */
  readonly title?: string;
  readonly label: string;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  /** Facts shown while on. */
  readonly children?: ReactNode;
}): ReactElement {
  const id = useId();
  return (
    <div data-short-facts data-short-switch>
      {/* The whole row turns it: the switch alone is too small for a finger. */}
      <label htmlFor={id} title={title} data-short-fact data-short-switch-label>
        <span>{label}</span>
        <Switch
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
        />
      </label>
      {checked ? children : null}
    </div>
  );
}

/** The amount of a payment, big, in the left column. */
export function ShortAmount({
  field,
  label,
  required = false,
  error,
  unit,
  children,
}: {
  readonly field?: string;
  readonly label: ReactNode;
  readonly required?: boolean;
  readonly error?: ReactNode;
  readonly unit?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-short-amount
      data-doc-field={field}
      data-invalid={error ? true : undefined}
    >
      <span data-short-label>
        {label}
        {required ? <span data-short-star>{'\u00a0*'}</span> : null}
      </span>
      <div data-short-amount-box>
        {children}
        {unit ? <span data-short-unit>{unit}</span> : null}
      </div>
      {error ? <p data-short-error>{error}</p> : null}
    </div>
  );
}
