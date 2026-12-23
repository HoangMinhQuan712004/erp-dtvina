/**
 * "Thêm quy trình" in a project of short forms (`sx-moi-quy-trinh-lenh-chay`): the name, code and description with the
 * three figures at the left, the diagram of the operations at the right.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  CatalogFields,
  type CatalogFieldsProps,
} from '../../catalogs/fields.js';
import { durationText, figuresOfSteps, stepsOfRows } from '../flow/model.js';
import { RoutingLines } from '../routing-lines.js';

export function RoutingShortForm(props: CatalogFieldsProps): ReactElement {
  const { t } = useTranslation();
  const { description, draft, onChange, config } = props;
  const rows = draft.lines.operations ?? [];
  const line = description.lines.find((item) => item.key === 'operations');
  const figures = figuresOfSteps(stepsOfRows(rows));
  const words = {
    hours: t('manufacturingShort.flow.hourUnit'),
    minutes: t('manufacturingShort.flow.minuteUnit'),
  };
  return (
    <div className='grid min-w-0 gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]'>
      <div className='grid min-w-0 content-start gap-4'>
        <CatalogFields
          {...props}
          config={{ ...config, span: { name: 4, code: 4, description: 4 } }}
          linesExcept={['operations']}
        />
        <dl className='grid rounded-[10px] border bg-card text-sm'>
          {(
            [
              ['manufacturingShort.view.operationTotal', String(rows.length)],
              [
                'manufacturingShort.flow.machineHours',
                durationText(figures.total, words),
              ],
              [
                'manufacturingShort.flow.fastest',
                durationText(figures.minutes, words),
              ],
            ] as const
          ).map(([key, value]) => (
            <div
              key={key}
              className='flex justify-between gap-3 px-3.5 py-2.5 not-first:border-t'
            >
              <dt className='text-muted-foreground'>{t(key)}</dt>
              <dd className='font-semibold tabular-nums'>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className='min-w-0'>
        {line && onChange ? (
          <RoutingLines
            place={props.place}
            line={line}
            rows={rows}
            onChange={(next) =>
              onChange({
                ...draft,
                lines: { ...draft.lines, operations: [...next] },
              })
            }
            problems={(props.problems ?? {}) as Record<string, string>}
            refs={props.refs}
          />
        ) : null}
      </div>
    </div>
  );
}
