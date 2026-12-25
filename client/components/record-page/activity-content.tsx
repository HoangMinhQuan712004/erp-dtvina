import { useTranslation } from '@nocobase/i18n/client';
import { Link, useSearchParams } from 'react-router';
import { useState, type ReactElement, type ReactNode } from 'react';

import { RecordLink } from '#components/record-link';
import { Button } from '#components/ui/button';

import { holdStep, isConfirmation, statusOf, upper } from './activity-tag.js';
import { useRecordPage } from './context.js';
import {
  activityLines,
  activityValue,
  asNumber,
  type ActivityDocument,
  type ActivityPage,
  type RecordActivity,
} from './model.js';

const lower = (text: string): string =>
  text.charAt(0).toLocaleLowerCase() + text.slice(1);
/** Where link `index` stands in a translated sentence: a private-use character no text holds. */
const place = (index: number): string => String.fromCharCode(0xe001 + index);

/** A translated sentence with links where the `place` characters stand. */
function withLinks(sentence: string, links: readonly ReactNode[]): ReactNode[] {
  return sentence
    .split(/([\uE001-\uE009])/u)
    .map((part, index) =>
      index % 2 ? (
        <span key={index}>{links[part.charCodeAt(0) - 0xe001]}</span>
      ) : (
        part
      ),
    );
}

function DocumentName({
  found,
}: {
  readonly found: ActivityDocument;
}): ReactElement {
  const { t } = useTranslation();
  const { linkTo } = useRecordPage();
  if (found.forbidden || !found.id)
    return <span>{t('recordPage.related.forbidden')}</span>;
  return (
    <RecordLink
      className='font-semibold text-primary'
      to={linkTo(found.type, found.id, found.number)}
    >
      {found.number ?? t('recordPage.log.unnumbered')}
    </RecordLink>
  );
}

interface EditRow {
  readonly key: string;
  readonly label: string;
  /** Old and new value; without them `text` is the whole of the row. */
  readonly from?: string;
  readonly to?: string;
  readonly text?: string;
}

function useEditRows(
  activity: RecordActivity,
  titles: ActivityPage['titles'],
): EditRow[] {
  const { t, i18n } = useTranslation();
  const { bundle, fieldLabel } = useRecordPage();
  const refs = activity.people
    ? {
        units: {},
        ...bundle.refs,
        users: { ...bundle.refs?.users, ...activity.people },
      }
    : bundle.refs;
  const value = (field: string, found: unknown) =>
    activityValue(field, found, t, refs, activity.names, i18n.language);
  const named = (found: unknown): string =>
    typeof found === 'string'
      ? (activity.names?.[found] ?? found)
      : typeof found === 'number'
        ? String(found)
        : '';
  const headerLabel = (field: string) => {
    const label = fieldLabel(field);
    if (label !== field) return label;
    const title = titles?.fields[field];
    return title ? t(title) : t('recordPage.log.otherField');
  };
  const rows: EditRow[] = Object.entries(activity.changes?.fields ?? {}).map(
    ([field, change]) =>
      change === 'hidden'
        ? {
            key: field,
            label: headerLabel(field),
            text: t('recordPage.log.changedHidden'),
          }
        : {
            key: field,
            label: headerLabel(field),
            from: value(field, asNumber(change.from, change.to)),
            to: value(field, asNumber(change.to, change.from)),
          },
  );
  for (const [table, found] of Object.entries(activity.changes?.rows ?? {})) {
    const lineTitle = (field: string) => {
      const title = titles?.lines[table]?.[field];
      return title ? t(title) : t('recordPage.log.otherField');
    };
    const described = (line: Readonly<Record<string, unknown>>) =>
      [
        named(
          line.itemName ??
            Object.entries(line).find(
              ([field]) => !['itemName', 'qty', 'uom'].includes(field),
            )?.[1],
        ),
        line.qty === undefined || line.qty === null
          ? ''
          : value('qty', Number(line.qty)),
        line.uom ? named(line.uom) : '',
      ]
        .filter(Boolean)
        .join(' ');
    found.added.forEach((line, index) =>
      rows.push({
        key: `${table}.added.${index}`,
        label: t('recordPage.log.lineAdded'),
        text: described(line),
      }),
    );
    found.removed.forEach((line, index) =>
      rows.push({
        key: `${table}.removed.${index}`,
        label: t('recordPage.log.lineRemoved'),
        text: described(line),
      }),
    );
    for (const line of found.changed)
      for (const [field, change] of Object.entries(line.fields ?? {})) {
        const name = named(line.label);
        const label =
          field === 'qty' && name
            ? name
            : [name, lineTitle(field)].filter(Boolean).join(', ');
        rows.push(
          change === 'hidden'
            ? {
                key: `${table}.${line.id}.${field}`,
                label,
                text: t('recordPage.log.changedHidden'),
              }
            : {
                key: `${table}.${line.id}.${field}`,
                label,
                from: value(field, asNumber(change.from, change.to)),
                to: value(field, asNumber(change.to, change.from)),
              },
        );
      }
    if (found.more)
      rows.push({
        key: `${table}.more`,
        label: '',
        text: t('recordPage.log.moreLines', { count: found.more }),
      });
  }
  // A row written before lines were kept: only that the list changed.
  if (Array.isArray(activity.changes?.details?.lines))
    rows.push({
      key: 'lines',
      label: '',
      text: t('recordPage.log.linesChanged'),
    });
  return rows;
}

const SHOWN_EDITS = 4;

function Edits({
  activity,
  titles,
}: {
  readonly activity: RecordActivity;
  readonly titles: ActivityPage['titles'];
}): ReactElement {
  const { t } = useTranslation();
  const rows = useEditRows(activity, titles);
  const [open, setOpen] = useState(false);
  if (!rows.length) return <span>{t('recordPage.log.saved')}</span>;
  return (
    <div className='grid min-w-0 gap-1' data-slot='record-log-edits'>
      {(open ? rows : rows.slice(0, SHOWN_EDITS)).map((row) => (
        <div
          key={row.key}
          className='grid min-w-0 gap-x-3 sm:grid-cols-[minmax(7rem,13rem)_minmax(0,1fr)]'
        >
          {row.label ? (
            <span className='min-w-0 break-words text-muted-foreground'>
              {row.label}
            </span>
          ) : null}
          <span
            className={
              row.label
                ? 'min-w-0 break-words'
                : 'min-w-0 break-words sm:col-span-2'
            }
          >
            {row.text ?? (
              <>
                <del className='mr-2 text-muted-foreground'>{row.from}</del>
                <span className='mr-2 text-muted-foreground'>
                  {t('recordPage.log.becomes')}
                </span>
                <ins className='font-semibold no-underline'>{row.to}</ins>
              </>
            )}
          </span>
        </div>
      ))}
      {rows.length > SHOWN_EDITS ? (
        <Button
          variant='link'
          size='sm'
          className='h-auto justify-self-start p-0 pointer-coarse:min-h-11'
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open
            ? t('recordPage.log.fewer')
            : t('recordPage.log.all', { count: rows.length })}
        </Button>
      ) : null}
    </div>
  );
}

/** The sentence of one row: what happened, in the words of the business, with the documents as links. */
function Sentence({
  activity,
  titles,
}: {
  readonly activity: RecordActivity;
  readonly titles: ActivityPage['titles'];
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { bundle, fieldLabel } = useRecordPage();
  const [params] = useSearchParams();
  const { action, work, object } = activity;
  const number = (value: number) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(
      value,
    );
  const typeKey = object?.type ?? bundle.type.key;
  const typeTitle =
    titles?.types[typeKey] ?? (object ? work?.typeTitle : bundle.type.title);
  const type = lower(typeTitle ? t(typeTitle) : t('recordPage.log.aDocument'));
  const links = object ? [<DocumentName key='object' found={object} />] : [];
  const say = (key: string, values: Record<string, unknown> = {}) =>
    withLinks(
      t(`recordPage.log.sentences.${key}`, {
        number: object ? place(0) : '',
        type,
        ...values,
      })
        .replace(/ {2,}/gu, ' ')
        .trim(),
      links,
    );
  const amount = work?.amount
    ? `, ${number(work.amount.value)}${
        work.amount.currency && work.amount.currency !== 'VND'
          ? ` ${work.amount.currency}`
          : ''
      }`
    : '';
  const quantity = work?.quantity;
  const what = quantity
    ? [number(quantity.qty), quantity.uom, quantity.item]
        .filter(Boolean)
        .join(' ') +
      (work?.more ? t('recordPage.log.moreItems', { count: work.more }) : '')
    : '';
  const rest =
    work?.rest === undefined
      ? ''
      : work.rest === 0
        ? t('recordPage.log.full')
        : t('recordPage.log.rest', {
            qty: [number(work.rest), work.more ? '' : quantity?.uom]
              .filter(Boolean)
              .join(' '),
          });

  const hold =
    action === 'record.transition' ? holdStep(activity) : undefined;
  if (hold) return <span>{say(hold)}</span>;
  if (action === 'work.create') {
    // A row written before the names were kept only says that the next job was made.
    const { receiver, task } = activity.changes?.details ?? {};
    return (
      <span>
        {typeof receiver === 'string' && typeof task === 'string'
          ? say('workFor', { who: receiver, task: t(task) })
          : say('workMade')}
      </span>
    );
  }
  if (action === 'record.transition' && work && object) {
    if (work.tag === 'delivery' || work.tag === 'receipt')
      return (
        <span>
          {say(work.tag, { what })}
          {rest}
        </span>
      );
    if (work.tag === 'invoice' || work.tag === 'order')
      return (
        <span>
          {say(work.tag)}
          {amount}
        </span>
      );
    if (work.tag === 'payment')
      return (
        <span>
          {say(`payment.${work.direction ?? 'pay'}`)}
          {amount}
        </span>
      );
    if (work.tag === 'production')
      return <span>{say('production', { what })}</span>;
    if (work.tag === 'stock')
      return (
        <span>
          {say('stock', {
            verb: t(`recordPage.log.purposes.${work.purpose ?? ''}`, {
              defaultValue: t('recordPage.log.purposes.other'),
            }),
            what,
          })}
        </span>
      );
    if (work.tag === 'job')
      return <span>{say('job', { operation: work.operation ?? '' })}</span>;
    return <span>{say('confirmed')}</span>;
  }
  if (action === 'record.transition') {
    const to = statusOf(activity);
    if (isConfirmation(activity))
      return (
        <span>
          {say('confirm')}
          {amount}
        </span>
      );
    if (to !== undefined)
      return (
        <span>
          {say('moved', {
            status: activityValue('status', to, t, bundle.refs),
          })}
        </span>
      );
  }
  if (action === 'record.cancel') return <span>{say('cancel')}</span>;
  if (action === 'record.create') {
    const sources = activity.changes?.details?.sources as
      readonly ActivityDocument[] | undefined;
    if (sources?.length) {
      const from = sources.map((source, index) => (
        <DocumentName key={index} found={source} />
      ));
      const places = sources
        .map((_, index) => place(links.length + index))
        .join(', ');
      return (
        <span>
          {withLinks(
            t('recordPage.log.sentences.createFrom', {
              number: object ? place(0) : '',
              type,
              source: places,
            }).replace(/ {2,}/gu, ' '),
            [...links, ...from],
          )}
        </span>
      );
    }
    return <span>{say('create')}</span>;
  }
  // A row of a letter opens it: an answer by its id, what we sent by the moment (the page reads `?mail=`).
  const mailId = activity.changes?.details?.mailId;
  const letterLink =
    (action === 'record.emailSent' || action === 'record.emailReceived') &&
    typeof mailId === 'string'
      ? mailId
      : action === 'record.emailSent'
        ? `at:${activity.occurredAt}`
        : null;
  // The other actions (printing, sending, giving away, holding a payment, work) keep their own sentences.
  const said = activityLines(
    activity,
    t,
    fieldLabel,
    bundle.refs,
    i18n.language,
  )
    .map((line) => upper(line.text))
    .join(', ');
  return (
    <span>
      {letterLink && !object && bundle.type.key === 'quotation' ? (
        <Link
          to={{
            search: `?${new URLSearchParams([
              ...[...params].filter(([name]) => name !== 'mail'),
              ['mail', letterLink],
            ])}`,
          }}
          replace
          className='text-primary hover:underline pointer-coarse:inline-block pointer-coarse:py-2'
        >
          {said}
        </Link>
      ) : (
        said
      )}
      {object ? (
        <>
          {', '}
          <DocumentName found={object} />
        </>
      ) : null}
    </span>
  );
}

/** The "Nội dung" of one row of the Nhật ký. */
export function ActivityContent({
  activity,
  titles,
}: {
  readonly activity: RecordActivity;
  readonly titles: ActivityPage['titles'];
}): ReactElement {
  const { t } = useTranslation();
  const object = activity.object;
  return (
    <div className='grid min-w-0 gap-1 break-words'>
      {activity.action === 'record.update' ? (
        <>
          {object ? (
            <span>
              {titles?.types[object.type]
                ? `${t(titles.types[object.type])} `
                : ''}
              <DocumentName found={object} />
            </span>
          ) : null}
          <Edits activity={activity} titles={titles} />
        </>
      ) : (
        <Sentence activity={activity} titles={titles} />
      )}
      {activity.reason ? (
        <span className='text-muted-foreground'>
          {t('recordPage.activity.reason', { reason: activity.reason })}
        </span>
      ) : null}
    </div>
  );
}
