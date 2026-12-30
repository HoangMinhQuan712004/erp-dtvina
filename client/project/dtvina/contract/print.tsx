import { useTranslation } from '@nocobase/i18n/client';
import { Printer } from 'lucide-react';
import { Fragment, useState, type ReactElement } from 'react';

import { BodyPortal } from '#components/body-portal';
import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { SegmentedButtons } from '#components/segmented-buttons';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import type { ContractFigures } from './model.js';
import {
  PRINT_TEXT,
  type PrintLanguage,
  type PrintText,
} from './print-text.js';
import './print.css';

interface Party {
  readonly name: string;
  readonly address: string | null;
  readonly taxId: string | null;
  readonly phone: string | null;
  readonly rep: string | null;
}

/** `GET /api/dtv/contracts/:id/print` (server/project/dtvina/contract/routes.ts). */
export interface ContractPaper {
  readonly number: string;
  readonly title: string;
  readonly signDate: string | null;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly deliveryAddress: string | null;
  readonly terms: string | null;
  readonly depositPercent: number;
  readonly quotation: {
    readonly number: string;
    readonly date: string | null;
  } | null;
  readonly seller: Party;
  readonly buyer: Party;
  readonly lines: readonly {
    readonly name: string;
    readonly uom: string;
    readonly qty: number;
    readonly rate: number | null;
    readonly amount: number | null;
  }[];
  /** Null for who may not see the price: the paper then has no money. */
  readonly money:
    | (ContractFigures & {
        readonly deposit: number;
        readonly rest: number;
        readonly words: Readonly<Record<PrintLanguage, string>>;
      })
    | null;
}

/** To be filled in by hand. */
const DOTS = '……………………………';

function PartyBlock({
  party,
  heading,
  text,
}: {
  readonly party: Party;
  readonly heading: string;
  readonly text: PrintText;
}): ReactElement {
  const rows = [
    ['name', party.name],
    ['address', party.address],
    ['taxId', party.taxId],
    ['phone', party.phone],
    ['rep', party.rep ?? DOTS],
  ] as const;
  return (
    <>
      <h3>{heading}</h3>
      <dl>
        {rows.map(([key, value]) =>
          value ? (
            <Fragment key={key}>
              <dt>{text.party[key]}</dt>
              <dd>{key === 'name' ? <b>{value}</b> : value}</dd>
            </Fragment>
          ) : null,
        )}
      </dl>
    </>
  );
}

/** The contract as it is signed, in one language. */
export function ContractDocument({
  paper,
  language,
}: {
  readonly paper: ContractPaper;
  readonly language: PrintLanguage;
}): ReactElement {
  const text = PRINT_TEXT[language];
  const { money } = paper;
  const format = new Intl.NumberFormat(text.locale, {
    maximumFractionDigits: 6,
  });
  const say = (value: number): string => format.format(value);
  const day = (value: string | null): string => (value ? dayText(value) : DOTS);
  const start = paper.startDate ?? paper.signDate;
  const totals = money
    ? ([
        ['goods', money.goodsAmount],
        ['discount', money.discountAmount],
        ['charges', money.chargesAmount],
        ['vat', money.vatAmount],
      ] as const)
    : [];
  return (
    <article className='dtv-contract' lang={language}>
      <div className='dtv-contract-state'>
        <b>{text.state}</b>
        <b>{text.motto}</b>
      </div>
      <h2>{text.heading}</h2>
      <div className='dtv-contract-number'>
        {text.number(paper.number)}. {paper.title}
      </div>
      {text.basis.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {paper.quotation ? (
        <p>{text.quoted(paper.quotation.number, day(paper.quotation.date))}</p>
      ) : null}
      <p>{text.today(day(paper.signDate))}</p>
      <PartyBlock
        party={paper.buyer}
        heading={text.buyer.heading}
        text={text}
      />
      <PartyBlock
        party={paper.seller}
        heading={text.seller.heading}
        text={text}
      />
      <p>{text.intro}</p>

      <h3>{text.goods}</h3>
      <table>
        <thead>
          <tr>
            <th>{text.columns.no}</th>
            <th>{text.columns.name}</th>
            <th>{text.columns.uom}</th>
            <th>{text.columns.qty}</th>
            {money ? (
              <>
                <th>{text.columns.rate}</th>
                <th>{text.columns.amount}</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {paper.lines.map((line, index) => (
            // eslint-disable-next-line react/no-array-index-key -- two lines may name the same goods, and the paper never changes
            <tr key={index}>
              <td data-center>{index + 1}</td>
              <td>{line.name}</td>
              <td data-center>{line.uom}</td>
              <td data-end>{say(line.qty)}</td>
              {money ? (
                <>
                  <td data-end>{say(line.rate ?? 0)}</td>
                  <td data-end>{say(line.amount ?? 0)}</td>
                </>
              ) : null}
            </tr>
          ))}
          {totals.map(([key, value]) =>
            value !== 0 || key === 'goods' || key === 'vat' ? (
              <tr key={key}>
                <td colSpan={5}>{text.totals[key]}</td>
                <td data-end>{say(value)}</td>
              </tr>
            ) : null,
          )}
          {money ? (
            <tr data-total>
              <td colSpan={5}>{text.totals.total}</td>
              <td data-end>{say(money.totalAmount)}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      {money ? (
        <p>
          {text.inWords}:{' '}
          <b>
            <em>{money.words[language]}</em>
          </b>
        </p>
      ) : null}

      <h3>{text.value}</h3>
      {money ? (
        <>
          <p>{text.valueIs(say(money.totalAmount), money.words[language])}</p>
          {paper.depositPercent > 0 ? (
            <p>{text.deposit(say(paper.depositPercent), say(money.deposit))}</p>
          ) : null}
          {paper.depositPercent < 100 ? (
            <p>{text.rest(say(100 - paper.depositPercent), say(money.rest))}</p>
          ) : null}
        </>
      ) : null}
      <p>{text.transfer}</p>

      <h3>{text.delivery}</h3>
      <p>{text.inForce(day(start), paper.endDate ? day(paper.endDate) : '')}</p>
      <p>{text.place(paper.deliveryAddress ?? DOTS)}</p>
      <p>{text.papers}</p>

      <h3>{text.quality}</h3>
      {text.qualityText.map((line) => (
        <p key={line}>{line}</p>
      ))}

      <h3>{text.duties}</h3>
      {text.dutiesText.map((line) => (
        <p key={line}>{line}</p>
      ))}

      <h3>{text.general}</h3>
      {paper.terms ? <p className='dtv-contract-terms'>{paper.terms}</p> : null}
      {text.generalText.map((line) => (
        <p key={line}>{line}</p>
      ))}

      <div className='dtv-contract-sign'>
        {(['buyer', 'seller'] as const).map((side) => (
          <div key={side}>
            <b>{text[side].sign}</b>
            <i>{text.signHint}</i>
            <span>{paper[side].rep}</span>
          </div>
        ))}
      </div>
    </article>
  );
}

/** The contract as it will be printed, in Vietnamese or in English, and the button that opens the browser's print page. */
export function ContractPrintDialog({
  id,
  onClose,
}: {
  readonly id: string;
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [language, setLanguage] = useState<PrintLanguage>(
    i18n.language.startsWith('vi') ? 'vi' : 'en',
  );
  const read = useListData<{ data: ContractPaper }>(
    `dtv/contracts/${encodeURIComponent(id)}/print`,
  );
  const paper = read.data?.data;
  return (
    <>
      <FormDialog
        open
        onClose={onClose}
        size='xl'
        header={
          <OverlayHeader
            lead={<TileLead icon={Printer} tone='orange' />}
            title={t('dtvContract.print.title')}
            description={paper?.number}
          />
        }
        footer={
          <OverlayFooter
            cancelLabel={t('actions.close')}
            primary={{
              label: t('dtvContract.print.now'),
              disabled: !paper,
              onClick: () => window.print(),
            }}
          />
        }
      >
        <SegmentedButtons<PrintLanguage>
          value={language}
          ariaLabel={t('dtvContract.print.language')}
          options={[
            { value: 'vi', label: t('dtvContract.print.vi') },
            { value: 'en', label: t('dtvContract.print.en') },
          ]}
          onChange={setLanguage}
        />
        {paper ? (
          <div className='mt-4 overflow-x-auto rounded-lg border bg-white p-6'>
            <ContractDocument paper={paper} language={language} />
          </div>
        ) : read.error ? (
          <p role='alert' className='py-6 text-center text-muted-foreground'>
            {t('dtvContract.print.failed')}
          </p>
        ) : (
          <Skeleton className='mt-4 h-60 w-full' />
        )}
      </FormDialog>
      {paper ? (
        <BodyPortal>
          <div className='dtv-contract-sheet' aria-hidden>
            <ContractDocument paper={paper} language={language} />
          </div>
        </BodyPortal>
      ) : null}
    </>
  );
}
