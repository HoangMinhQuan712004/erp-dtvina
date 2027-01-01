import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ListChecks } from 'lucide-react';
import { lazy, Suspense, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { companyToday } from '#lib/company-day';
import { dayText } from '#lib/day-text';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { paperPath } from '../order/model.js';
import { BeyondNote } from './beyond-note.js';
import { boxOf, makeable, type WaitingLine } from './model.js';
import { LINK, OrdersCell, PaperLink } from './refs.js';
import { useWide } from './use-wide.js';

const WorkOrderBox = lazy(() =>
  import('../../../pages/manufacturing/from-order/make-box.js').then((m) => ({
    default: m.WorkOrderMakeBox,
  })),
);

const FIGURES = ['ordered', 'delivered', 'stock', 'working'] as const;

/**
 * "Đơn chờ lên lệnh": each line of a confirmed order the workshop still has to make something of. The figures of a row add up to
 * the last one, and "Lên lệnh" opens the core's own box of work orders with that figure in it, to be kept in the plan first.
 */
export function LinesTab({
  lines,
  searching,
  onPlanned,
}: {
  readonly lines: readonly WaitingLine[];
  readonly searching: boolean;
  /** The work orders were saved into the plan. */
  readonly onPlanned: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const toaster = useToaster();
  const canMake = useDocumentCan('workOrder', 'create').can;
  const bomRight = useDocumentCan('bom', 'create');
  const wide = useWide('64rem');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [box, setBox] = useState<ReturnType<typeof boxOf>>();
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvPlan.lines.${key}`, values);
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const today = companyToday();
  if (!lines.length)
    return (
      <EmptyState
        icon={ListChecks}
        tone='green'
        title={words(searching ? 'noMatch' : 'empty')}
      />
    );
  const mayPick = (line: WaitingLine): boolean =>
    canMake &&
    line.bom.state === 'ready' &&
    line.order.id !== null &&
    makeable(line) > 0;
  const pickable = lines.filter(mayPick);
  const picked = pickable.filter((line) => chosen.has(line.lineId));
  const tick = (line: WaitingLine, on: boolean): void => {
    const next = new Set(chosen);
    if (on) next.add(line.lineId);
    else next.delete(line.lineId);
    setChosen(next);
  };
  const tickBox = (line: WaitingLine): ReactElement => (
    <Checkbox
      aria-label={words('pick', { item: line.itemName })}
      className='pointer-coarse:size-6'
      disabled={!mayPick(line)}
      checked={mayPick(line) && chosen.has(line.lineId)}
      onCheckedChange={(on) => tick(line, Boolean(on))}
    />
  );
  const due = (line: WaitingLine): ReactElement => (
    <span
      className={
        line.due && line.due < today
          ? 'font-semibold text-destructive'
          : undefined
      }
    >
      {line.due ? dayText(line.due) : words('noDay')}
      {line.due && line.due < today ? (
        <small className='block text-13'>{words('overdue')}</small>
      ) : null}
    </span>
  );
  const works = (line: WaitingLine): ReactElement | null =>
    line.works.length ? (
      <span className='block text-13'>
        {line.works.map((paper, index) => (
          <span key={paper.id ?? index}>
            {index ? ', ' : ''}
            <PaperLink to={paperPath(paper)}>
              {paper.number ?? words('someWork')}
            </PaperLink>
          </span>
        ))}
      </span>
    ) : null;
  const bom = (line: WaitingLine): ReactElement | null => {
    if (line.bom.state === 'ready') return null;
    const draft = line.bom.state === 'draft';
    const to =
      draft && line.bom.id
        ? `/manufacturing/boms/${encodeURIComponent(line.bom.id)}`
        : `/manufacturing/boms/new?${new URLSearchParams({ itemId: line.itemId }).toString()}`;
    return (
      <span className='grid gap-0.5 text-13'>
        <b className='text-tone-amber-foreground'>
          {words(draft ? 'bomDraft' : 'bomNone')}
        </b>
        <span className='text-pretty text-muted-foreground'>
          {words(draft ? 'bomDraftHint' : 'bomNoneHint')}
        </span>
        {draft || bomRight.can ? (
          <Link to={to} className={LINK}>
            {words(draft ? 'openBom' : 'makeBom')}
          </Link>
        ) : bomRight.isPending ? null : (
          <span className='text-muted-foreground'>{words('bomBy')}</span>
        )}
      </span>
    );
  };
  const button = (line: WaitingLine): ReactElement | null =>
    line.bom.state !== 'ready' ? (
      bom(line)
    ) : mayPick(line) ? (
      <Button
        type='button'
        size='sm'
        className='pointer-coarse:min-h-11'
        onClick={() => setBox(boxOf([line]))}
      >
        {words('make')}
      </Button>
    ) : (
      <span className='text-13 text-muted-foreground'>
        {t('dtvOrder.next.doneBy', {
          department: t('dtvOrder.next.departments.production'),
        })}
      </span>
    );
  const make = (line: WaitingLine): ReactElement => (
    <span className='grid justify-items-start gap-2'>
      {line.bom.state === 'ready' && !makeable(line) ? null : button(line)}
      {line.beyond ? (
        <BeyondNote beyond={line.beyond} itemId={line.itemId} uom={line.uom} />
      ) : null}
    </span>
  );
  const left = (line: WaitingLine): string =>
    `${figure(line.toMake)} ${line.uom.toLocaleLowerCase()}`;
  return (
    <div className='grid gap-3'>
      <div className='flex min-h-9 flex-wrap items-center gap-3'>
        <p className='min-w-0 flex-1 basis-72 text-13 text-pretty text-muted-foreground'>
          {words('rule')}
        </p>
        {picked.length ? (
          <Button
            type='button'
            className='pointer-coarse:min-h-11'
            onClick={() => setBox(boxOf(picked))}
          >
            {words('makeMany', { count: picked.length })}
          </Button>
        ) : null}
      </div>
      {wide ? null : (
        <ul className='grid gap-2'>
          {lines.map((line) => (
            <li
              key={line.lineId}
              className='grid gap-2 rounded-lg border bg-card p-3 text-sm'
            >
              <span className='flex items-start gap-3'>
                <span className='grid min-h-6 place-items-center'>
                  {tickBox(line)}
                </span>
                <span className='min-w-0 flex-1'>
                  <b className='block break-words'>{line.itemName}</b>
                  <OrdersCell orders={[line.order]} />
                </span>
                <span className='text-right'>{due(line)}</span>
              </span>
              <dl className='grid grid-cols-2 gap-x-4 gap-y-1 text-13'>
                {FIGURES.map((key) => (
                  <div key={key} className='flex justify-between gap-2'>
                    <dt className='text-muted-foreground'>{words(key)}</dt>
                    <dd className='tabular-nums'>{figure(line[key])}</dd>
                  </div>
                ))}
                {line.buying > 0 ? (
                  <div className='flex justify-between gap-2'>
                    <dt className='text-muted-foreground'>{words('bought')}</dt>
                    <dd className='tabular-nums'>{figure(line.buying)}</dd>
                  </div>
                ) : null}
              </dl>
              {works(line)}
              <span className='flex flex-wrap items-center justify-between gap-2'>
                <span>
                  {words('toMake')}:{' '}
                  <b className='tabular-nums'>{left(line)}</b>
                </span>
                {make(line)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {wide ? (
        <div className='rounded-lg border bg-card'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className='w-10'>
                  <Checkbox
                    aria-label={words('all')}
                    disabled={!pickable.length}
                    checked={
                      pickable.length > 0 && picked.length === pickable.length
                    }
                    onCheckedChange={(on) =>
                      setChosen(
                        new Set(on ? pickable.map(({ lineId }) => lineId) : []),
                      )
                    }
                  />
                </TableHead>
                <TableHead>{words('order')}</TableHead>
                <TableHead>{words('item')}</TableHead>
                {FIGURES.map((key) => (
                  <TableHead key={key} className='text-right'>
                    {words(key)}
                  </TableHead>
                ))}
                <TableHead className='text-right'>{words('toMake')}</TableHead>
                <TableHead>{words('due')}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line) => (
                <TableRow key={line.lineId} className='align-top'>
                  <TableCell>{tickBox(line)}</TableCell>
                  <TableCell className='min-w-44 whitespace-normal'>
                    <OrdersCell orders={[line.order]} />
                  </TableCell>
                  <TableCell className='min-w-44 font-medium whitespace-normal'>
                    {line.itemName}
                  </TableCell>
                  {FIGURES.map((key) => (
                    <TableCell key={key} className='text-right tabular-nums'>
                      {figure(line[key])}
                      {key === 'working' ? works(line) : null}
                      {key === 'stock' && line.buying > 0 ? (
                        <small className='block text-13 text-muted-foreground'>
                          {words('buying', { qty: figure(line.buying) })}
                        </small>
                      ) : null}
                    </TableCell>
                  ))}
                  <TableCell className='text-right font-semibold tabular-nums'>
                    {left(line)}
                  </TableCell>
                  <TableCell className='tabular-nums'>{due(line)}</TableCell>
                  <TableCell className='max-w-64 whitespace-normal'>
                    {make(line)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {box ? (
        <Suspense fallback={null}>
          <WorkOrderBox
            orderId={box.orderId}
            first={box.first}
            onPlanned={(numbers) => {
              setBox(undefined);
              setChosen(new Set());
              toaster.show({
                type: 'success',
                title: t('dtvPlan.box.planned', {
                  numbers: numbers.join(', '),
                }),
              });
              onPlanned();
            }}
            onClose={() => {
              setBox(undefined);
              setChosen(new Set());
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
