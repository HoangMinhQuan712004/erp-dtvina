import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheck, ClipboardCheck } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import {
  FormDialog,
  FormField,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import {
  withoutRecordTab,
  type RecordPageBundle,
} from '#components/record-page/model';
import { DocumentRecordDrawer } from '#components/record-page/record-drawer';
import {
  useRecordRead,
  type RecordStep,
} from '#components/record-page/record-page';
import { StatusBadge } from '#components/status-badge';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { usePageSearch } from '#hooks/use-page-search';
import { dayText, momentText } from '#lib/day-text';
import { refusalData } from '#lib/refusal-metadata';

import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { ORDER_PATH } from '../../../pages/sales/selling/config.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  DEFECT_KINDS,
  INSPECTION,
  inspectionHref,
  INSPECTIONS_PATH,
  newInspectionHref,
  numberOf,
  useInspectedOrder,
  type InspectedOrder,
} from './model.js';
import { InspectionPhotos } from './photos.js';
import { ResultBadge } from './result.js';
import { useDefectWords } from './use-defect-words.js';

type Row = Readonly<Record<string, unknown>>;

/** The fields of the type that a person reads in the change log by our own words. */
const OWN_FIELDS: ReadonlySet<string> = new Set([
  'workOrderId',
  'itemId',
  'operationId',
  'inspectedOn',
  'inspector',
  'checkedQty',
  'passedQty',
  'failedQty',
  'result',
  'note',
  'waivedByName',
  'waiveReason',
]);

const LINK =
  'font-medium text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center';

function InspectionView({
  bundle,
  order,
}: {
  readonly bundle: RecordPageBundle;
  readonly order: InspectedOrder | undefined;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const words = useDefectWords();
  const { record } = bundle;
  const figure = (name: string): string =>
    formatAmount(textOf(record[name]) || '0', i18n.language);
  const nameOf = (catalog: string, field: string): string =>
    textOf(bundle.refs?.catalogs?.[catalog]?.[textOf(record[field])]?.name);
  const defects =
    (record.lines as { defects?: readonly Row[] } | undefined)?.defects ?? [];
  const facts: readonly (readonly [string, ReactNode])[] = [
    [
      'workOrderId',
      order ? (
        <Link
          to={`${WORK_ORDER_PATH}/${encodeURIComponent(order.id)}`}
          className={LINK}
        >
          {order.number}
        </Link>
      ) : null,
    ],
    [
      'salesOrder',
      order?.salesOrders.length ? (
        <span className='flex flex-wrap gap-x-3'>
          {order.salesOrders.map(({ id, number }) => (
            <Link
              key={id}
              to={`${ORDER_PATH}/${encodeURIComponent(id)}`}
              className={LINK}
            >
              {number}
            </Link>
          ))}
        </span>
      ) : null,
    ],
    ['itemId', order?.itemName || nameOf('item', 'itemId')],
    ['operationId', nameOf('operation', 'operationId')],
    ['inspectedOn', dayText(textOf(record.inspectedOn))],
    ['inspector', textOf(record.inspector)],
    ['note', textOf(record.note)],
  ];
  return (
    <div className='flex flex-col gap-5' data-slot='dtv-inspection'>
      {record.waivedAt ? (
        <div className='grid gap-0.5 rounded-lg border border-(--status-warning)/20 bg-(--status-warning-background) p-3 text-sm'>
          <b className='text-(--status-warning)'>
            {t('dtvInspection.waive.by', {
              name: textOf(record.waivedByName),
              time: momentText(textOf(record.waivedAt)),
            })}
          </b>
          <span className='break-words whitespace-pre-line'>
            {textOf(record.waiveReason)}
          </span>
        </div>
      ) : null}
      <dl className='grid grid-cols-3 gap-2 text-sm'>
        {(['checkedQty', 'passedQty', 'failedQty'] as const).map((name) => (
          <div key={name} className='rounded-lg bg-muted/60 p-3'>
            <dt className='text-13 text-muted-foreground'>
              {t(`dtvInspection.fields.${name}`)}
            </dt>
            <dd
              className={
                name === 'failedQty' && numberOf(record[name]) > 0
                  ? 'text-xl font-semibold text-destructive tabular-nums'
                  : 'text-xl font-semibold tabular-nums'
              }
            >
              {figure(name)}
            </dd>
          </div>
        ))}
      </dl>
      <dl className='grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-6 gap-y-1.5 text-sm'>
        {facts.map(([name, value]) =>
          value ? (
            <div key={name} className='contents'>
              <dt className='text-muted-foreground'>
                {t(`dtvInspection.fields.${name}`)}
              </dt>
              <dd className='break-words whitespace-pre-line'>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {defects.length ? (
        <section className='flex flex-col gap-2'>
          <h3 className='text-sm font-semibold'>
            {t('dtvInspection.defects')}
          </h3>
          <ul className='divide-y rounded-lg border text-sm'>
            {defects.map((row, index) => {
              const kind =
                DEFECT_KINDS.find((one) => one === row.kind) ?? 'broken';
              return (
                <li
                  key={textOf(row.id) || index}
                  className='grid gap-0.5 px-3 py-2'
                >
                  <span className='flex justify-between gap-3'>
                    <b>{words.kind(kind)}</b>
                    <b className='text-destructive tabular-nums'>
                      {words.qty(kind, numberOf(row.qty))}
                    </b>
                  </span>
                  {row.note ? (
                    <span className='break-words'>{textOf(row.note)}</span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      <InspectionPhotos recordId={textOf(record.id)} />
    </div>
  );
}

/** "Cho qua": the goods come in although the inspection failed. The reason stays on the inspection. */
function WaiveDialog({
  id,
  number,
  onClose,
}: {
  readonly id: string;
  readonly number: string;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  async function waive(): Promise<void> {
    if (!reason.trim() || busy) return;
    setBusy(true);
    setFailed(undefined);
    try {
      await api.request({
        path: `dtv/inspections/${encodeURIComponent(id)}/waive`,
        method: 'POST',
        json: { reason: reason.trim() },
      });
      announceDataChange({ scopes: [`documents/${INSPECTION}`] });
      onClose();
    } catch (error) {
      setFailed(
        t(`docs.errors.${(error as { reason?: string } | null)?.reason}`, {
          ...refusalData(error),
          defaultValue: t('dtvInspection.waive.failed'),
        }),
      );
      setBusy(false);
    }
  }
  return (
    <FormDialog
      open
      onClose={onClose}
      busy={busy}
      header={
        <OverlayHeader
          lead={<TileLead icon={CircleCheck} tone='amber' />}
          eyebrow={number}
          title={t('dtvInspection.waive.title')}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('dtvInspection.waive.lead')}
          primary={{
            label: t('dtvInspection.waive.title'),
            onClick: () => void waive(),
            disabled: !reason.trim(),
            busy,
          }}
        />
      }
    >
      <FormField
        id='dtv-kcs-waive'
        label={t('dtvInspection.fields.waiveReason')}
        required
        error={failed}
      >
        <Textarea
          id='dtv-kcs-waive'
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </FormField>
    </FormDialog>
  );
}

function InspectionRecord({ id }: { readonly id: string }): ReactElement {
  const { t } = useTranslation();
  const search = usePageSearch();
  const navigate = useNavigate();
  const create = useDocumentCan(INSPECTION, 'create').can;
  const [waiving, setWaiving] = useState(false);
  const read = useRecordRead(INSPECTION, id);
  const record = read.data?.data.record;
  const orderId = textOf(record?.workOrderId);
  const { order } = useInspectedOrder(orderId);
  // Only the newest inspection of its operation holds the goods of the order back.
  const steps: RecordStep[] = order?.holding.includes(id)
    ? [
        ...(order.mayWaive
          ? [
              {
                key: 'waive',
                label: t('dtvInspection.waive.title'),
                icon: CircleCheck,
                onSelect: () => setWaiving(true),
              },
            ]
          : []),
        ...(create
          ? [
              {
                key: 'again',
                label: t('dtvInspection.again'),
                icon: ClipboardCheck,
                onSelect: () =>
                  void navigate(
                    newInspectionHref(orderId, textOf(record?.operationId)),
                  ),
              },
            ]
          : []),
      ]
    : [];
  return (
    <>
      <DocumentRecordDrawer
        type={INSPECTION}
        recordId={id}
        read={read}
        width={DRAWER_WIDTH.catalogSimple}
        icon={ClipboardCheck}
        tone='amber'
        list={{
          label: t('dtvInspection.title'),
          to: `${INSPECTIONS_PATH}${withoutRecordTab(search)}`,
        }}
        recordHref={(other) => `${inspectionHref(other)}${search}`}
        title={(bundle) => textOf(bundle.record.number)}
        badges={({ record: shown }) => (
          <>
            {shown.status === 'approved' ? null : (
              <StatusBadge size='sm'>
                {t(`docs.statuses.${textOf(shown.status)}`)}
              </StatusBadge>
            )}
            <ResultBadge
              result={shown.result === 'fail' ? 'fail' : 'pass'}
              waived={Boolean(shown.waivedAt)}
            />
          </>
        )}
        singleStatus={() => true}
        blocks={['quickActions', 'approval', 'owner']}
        copyable={false}
        comments
        sideColumn={false}
        stateSteps={() => steps}
        fieldLabel={(name) =>
          OWN_FIELDS.has(name)
            ? t(`dtvInspection.fields.${name}`)
            : t(`documents.columns.${name}`, { defaultValue: name })
        }
        tabs={[
          {
            value: 'info',
            label: t('dtvInspection.info'),
            content: (page) => (
              <InspectionView bundle={page.bundle} order={order} />
            ),
          },
        ]}
        watch={[`documents/${INSPECTION}`]}
      />
      {waiving ? (
        <WaiveDialog
          id={id}
          number={textOf(record?.number)}
          onClose={() => setWaiving(false)}
        />
      ) : null}
    </>
  );
}

export default function InspectionRecordPage(): ReactElement {
  const { id = '' } = useParams();
  return <InspectionRecord key={id} id={id} />;
}
