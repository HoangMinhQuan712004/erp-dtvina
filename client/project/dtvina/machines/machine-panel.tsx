import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CalendarClock, TriangleAlert, Wrench } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';

import {
  FormDialog,
  FormField,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import type { RecordPageContextValue } from '#components/record-page/context';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';

import {
  companyNow,
  DateTimeCell,
} from '../../../pages/accounting/assets/movement-fields.js';
import { textOf } from '../../../pages/catalogs/form-model.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  LINK,
  MACHINE_SCOPES,
  MAINTENANCE_PATH,
  mayBreak,
  REPAIR_PATH,
  type MachineFacts,
} from './model.js';
import { RepairLine } from './repair-line.js';
import { momentOf } from './repair.js';

const REPAIR = 'assetRepair';

const useMachineFacts = (id: string): MachineFacts | undefined =>
  useListData<{ data: MachineFacts }>(
    `dtv/machines/${encodeURIComponent(id)}/state`,
    { active: id !== '', scopes: [...MACHINE_SCOPES, 'documents/workOrder'] },
  ).data?.data;

const statusWord = (status: string): string =>
  status === 'active' || status === 'paused' ? status : 'approved';

/** Over the facts of a machine: what it is broken by, the orders that wait for it, and the maintenance it is due for. */
export function MachineNotice({
  id,
}: {
  readonly id: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const facts = useMachineFacts(id);
  if (!facts) return null;
  const { repairs, orders, due } = facts;
  return (
    <>
      {repairs.length ? (
        <section
          data-slot='dtv-machine-broken'
          className='grid gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm'
        >
          <b className='flex items-center gap-2 text-destructive'>
            <TriangleAlert aria-hidden className='size-4 shrink-0' />
            {t('dtvMachines.states.repairing')}
          </b>
          {repairs.map((repair, index) => (
            <div
              key={repair.id ?? index}
              className='grid justify-items-start gap-0.5'
            >
              <RepairLine repair={repair} />
            </div>
          ))}
          <b>
            {orders.length
              ? t('dtvMachines.held', { count: orders.length })
              : t('dtvMachines.heldNone')}
          </b>
          {orders.length ? (
            <ul className='grid gap-2'>
              {orders.map((order) => (
                <li
                  key={order.id}
                  className='grid justify-items-start gap-0.5 rounded-lg border bg-card px-3 py-2'
                >
                  <span className='flex w-full flex-wrap items-center justify-between gap-x-3'>
                    <Link
                      className={LINK}
                      to={`${WORK_ORDER_PATH}/${encodeURIComponent(order.id)}`}
                    >
                      {order.number}
                    </Link>
                    <span className='text-13 text-muted-foreground'>
                      {t(`dtvMachines.orders.${statusWord(order.status)}`)}
                    </span>
                  </span>
                  <span className='break-words'>{order.itemName}</span>
                  <span className='break-words text-13 text-muted-foreground'>
                    {order.operations.join(', ')}
                  </span>
                  {order.due ? (
                    <span className='text-13 text-muted-foreground'>
                      {t('dtvMachines.orderDue', { day: dayText(order.due) })}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {due ? (
        <p
          data-slot='dtv-machine-due'
          className='flex items-start gap-2 rounded-xl border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2.5 text-sm'
        >
          <CalendarClock aria-hidden className='mt-0.5 size-4 shrink-0' />
          {t('dtvMachines.dueSince', { day: dayText(due) })}
        </p>
      ) : null}
    </>
  );
}

function BrokenDialog({
  assetId,
  name,
  onClose,
}: {
  readonly assetId: string;
  readonly name: string;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [what, setWhat] = useState('');
  const [since, setSince] = useState(() => companyNow());
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // A second press after a lost answer makes no second repair.
  const submission = useSubmission();
  const noWords = tried && !what.trim();
  const ahead = since > companyNow();

  async function save(): Promise<void> {
    setTried(true);
    if (busy || !what.trim() || !since || ahead) return;
    setBusy(true);
    setError(undefined);
    const path = `documents/${REPAIR}/records`;
    const body = {
      values: {
        asset: assetId,
        repairStatus: 'pending',
        failureDate: momentOf(since),
        description: what.trim(),
      },
    };
    try {
      const made = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: { id: string; number?: string } }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!made) {
        setBusy(false);
        return;
      }
      announceDataChange({
        scopes: [`documents/${REPAIR}`, 'documents/asset'],
      });
      toaster.show({
        type: 'success',
        title: t('dtvMachines.report.saved', { number: made.number ?? '' }),
      });
      await navigate(`${REPAIR_PATH}/${encodeURIComponent(made.id)}`);
    } catch (caught) {
      settleSubmission(submission, caught);
      const reason = (caught as { reason?: string } | null)?.reason ?? '';
      setError(
        isPendingSubmission(caught)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${reason}`, {
              defaultValue: t('dtvMachines.report.failed'),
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
      dirty={what.trim() !== ''}
      header={
        <OverlayHeader
          lead={<TileLead icon={TriangleAlert} tone='orange' />}
          title={t('dtvMachines.report.title')}
          description={name}
        />
      }
      footer={
        <OverlayFooter
          cleanText=' '
          primary={{
            label: t('dtvMachines.report.save'),
            onClick: () => void save(),
            busy,
          }}
        />
      }
    >
      {error ? (
        <Alert variant='destructive' className='mb-4'>
          <AlertTitle>{error}</AlertTitle>
        </Alert>
      ) : null}
      <div className='grid gap-4'>
        <FormField
          id='dtv-broken-what'
          label={t('dtvMachines.report.what')}
          required
          error={noWords ? t('dtvMachines.report.whatMissing') : undefined}
        >
          <Textarea
            id='dtv-broken-what'
            rows={3}
            maxLength={4000}
            value={what}
            disabled={busy}
            aria-invalid={noWords || undefined}
            onChange={(event) => setWhat(event.target.value)}
          />
        </FormField>
        <FormField
          id='dtv-broken-since'
          label={t('dtvMachines.report.since')}
          required
          error={ahead ? t('dtvMachines.report.ahead') : undefined}
        >
          <DateTimeCell
            id='dtv-broken-since'
            label={t('dtvMachines.report.since')}
            value={since}
            onChange={setSince}
          />
        </FormField>
      </div>
    </FormDialog>
  );
}

/** The buttons of a machine: "Báo hỏng", or the repair it waits for; and its schedule of maintenance. */
export function MachineButtons({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { record } = page.bundle;
  const id = textOf(record.id);
  const approved = record.status === 'approved';
  const facts = useMachineFacts(approved ? id : '');
  const reports = useDocumentCan(REPAIR, 'create').can;
  const plans = useDocumentCan('assetMaintenance', 'create').can;
  const [open, setOpen] = useState(false);
  if (!approved) return null;
  const repair = facts?.repairs.find((one) => one.id);
  const live = mayBreak(textOf(record.assetStatus));
  const schedule = facts?.maintenanceId
    ? `${MAINTENANCE_PATH}/${encodeURIComponent(facts.maintenanceId)}`
    : facts && plans && live && record.maintenanceRequired === true
      ? `${MAINTENANCE_PATH}/new?${new URLSearchParams({ asset: id }).toString()}`
      : undefined;
  return (
    <>
      {schedule ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='pointer-coarse:h-11'
          onClick={() => void navigate(schedule)}
        >
          <CalendarClock data-icon='inline-start' aria-hidden />
          {t('dtvMachines.schedule')}
        </Button>
      ) : null}
      {repair?.id ? (
        <Button
          type='button'
          size='sm'
          className='pointer-coarse:h-11'
          onClick={() =>
            void navigate(
              `${REPAIR_PATH}/${encodeURIComponent(repair.id ?? '')}`,
            )
          }
        >
          <Wrench data-icon='inline-start' aria-hidden />
          {t('dtvMachines.openRepair')}
        </Button>
      ) : reports && live && facts && !facts.repairs.length ? (
        <Button
          type='button'
          size='sm'
          data-action='dtv-machine-broken'
          className='pointer-coarse:h-11'
          onClick={() => setOpen(true)}
        >
          <TriangleAlert data-icon='inline-start' aria-hidden />
          {t('dtvMachines.report.button')}
        </Button>
      ) : null}
      {open ? (
        <BrokenDialog
          assetId={id}
          name={textOf(record.assetName)}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
