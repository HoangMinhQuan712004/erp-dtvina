import { useTranslation } from '@nocobase/i18n/client';
import {
  Building2,
  CalendarDays,
  FileText,
  Handshake,
  ShoppingCart,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { ChoiceCombobox } from '#components/choice-combobox';
import { DatePicker } from '#components/date-picker';
import {
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { SegmentedButtons } from '#components/segmented-buttons';
import { TimeInput } from '#components/time-input';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { companyToday } from '#lib/company-day';

import {
  ACTIVITY_KINDS,
  ACTIVITY_PAPERS,
  type ActivityPaper,
} from '../../../../server/project/dtvina/activity/kinds.js';
import { FilesField } from './files.js';
import {
  ACTIVITIES,
  KIND_ICONS,
  minutesOf,
  outcomeInput,
  outcomeProblem,
  type ActivityBox,
  type PlanDraft,
} from './model.js';
import { OutcomeFields } from './outcome-fields.js';
import { Refusal } from './refusal.js';
import { useActivityWrite } from './use-activity-write.js';

const PAPER_ICONS: Readonly<Record<ActivityPaper, LucideIcon>> = {
  quotation: FileText,
  salesOrder: ShoppingCart,
  contract: Handshake,
};

/**
 * A piece of work with a customer in three parts: with whom and when, what about, what came of it and what is next. It is a plan
 * to come, or work done already that is only written down.
 */
export function PlanDialog({
  box,
  onBox,
}: {
  readonly box: Extract<ActivityBox, { view: 'plan' }>;
  readonly onBox: (box: ActivityBox | undefined) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { busy, error, write } = useActivityWrite();
  const [draft, setDraft] = useState<PlanDraft>(box.draft);
  const [files, setFiles] = useState<readonly File[]>([]);
  const [tried, setTried] = useState(false);
  const set = (next: Partial<PlanDraft>): void =>
    setDraft((held) => ({ ...held, ...next }));
  const label = (field: string): string => t(`dtvActivity.fields.${field}`);
  const missing = (empty: boolean): string | undefined =>
    tried && empty ? t('dtvActivity.required') : undefined;
  const done = draft.status === 'done';
  const noContent = !draft.content.trim();
  const minutes = minutesOf(draft.minutes);
  const ahead = done && draft.day > companyToday();
  const canPlan = box.canPlan ?? true;

  async function save(): Promise<void> {
    setTried(true);
    if (!draft.customerId || !draft.day || !draft.time || noContent) return;
    if (minutes === undefined || ahead) return;
    if (done && (!draft.result.trim() || outcomeProblem(draft, canPlan)))
      return;
    const { next, ...outcome } = outcomeInput(draft, draft, canPlan);
    const saved = await write(
      box.id ? `/${encodeURIComponent(box.id)}` : '',
      box.id ? 'PATCH' : 'POST',
      {
        customerId: draft.customerId,
        salesUserId: draft.salesUserId,
        kind: draft.kind,
        day: draft.day,
        time: draft.time,
        place: draft.place,
        content: draft.content,
        minutes,
        status: draft.status,
        result: done ? draft.result : null,
        ...outcome,
        next: done ? next : null,
        quotationId: draft.papers.quotation?.id ?? null,
        salesOrderId: draft.papers.salesOrder?.id ?? null,
        contractId: draft.papers.contract?.id ?? null,
      },
      done
        ? next
          ? 'dtvActivity.doneAndNext'
          : 'dtvActivity.doneSaved'
        : 'dtvActivity.saved',
    );
    if (saved)
      onBox(
        files.length ? { view: 'files', activity: saved, files } : undefined,
      );
  }

  return (
    <FormDialog
      open
      onClose={() => onBox(undefined)}
      size='lg'
      busy={busy}
      dirty={draft !== box.draft || files.length > 0}
      header={
        <OverlayHeader
          lead={<TileLead icon={CalendarDays} tone='orange' />}
          title={t(
            box.id
              ? 'dtvActivity.editTitle'
              : box.next
                ? 'dtvActivity.nextTitle'
                : done
                  ? 'dtvActivity.writeTitle'
                  : 'dtvActivity.newTitle',
          )}
        />
      }
      footer={
        <OverlayFooter
          cleanText=' '
          primary={{
            label: t(done ? 'dtvActivity.saveResult' : 'dtvActivity.save'),
            onClick: () => void save(),
            busy,
          }}
        />
      }
    >
      <div className='empty:hidden'>
        <Refusal>{error}</Refusal>
      </div>
      <FormSection title={t('dtvActivity.parts.who')} columns={2}>
        <FormField
          id='dtv-act-customer'
          className='col-span-full'
          label={label('customerId')}
          required
          error={missing(!draft.customerId)}
        >
          <CatalogPicker
            id='dtv-act-customer'
            label={label('customerId')}
            noun={t('dtvActivity.customerNoun')}
            source={`${ACTIVITIES}/customers`}
            icon={Building2}
            tone='orange'
            value={draft.customerId}
            selected={
              draft.customerId
                ? { code: '', name: draft.customerName, active: true }
                : undefined
            }
            disabled={busy}
            invalid={Boolean(missing(!draft.customerId))}
            onChange={(id, option) =>
              set({
                customerId: id,
                customerName: option?.name ?? '',
                // The papers were those of the customer chosen before.
                ...(id === draft.customerId
                  ? {}
                  : {
                      papers: {
                        quotation: null,
                        salesOrder: null,
                        contract: null,
                      },
                    }),
              })
            }
          />
        </FormField>
        <FormField id='dtv-act-kind' label={label('kind')} required>
          <ChoiceCombobox
            id='dtv-act-kind'
            label={label('kind')}
            value={draft.kind}
            disabled={busy}
            options={ACTIVITY_KINDS.map((kind) => {
              const Icon = KIND_ICONS[kind];
              return {
                value: kind,
                label: t(`dtvActivity.kinds.${kind}`),
                icon: <Icon aria-hidden className='size-4' />,
              };
            })}
            onChange={(next) =>
              set({
                kind: ACTIVITY_KINDS.find((one) => one === next) ?? draft.kind,
              })
            }
          />
        </FormField>
        <FormField id='dtv-act-person' label={label('salesUserId')}>
          <CatalogPicker
            id='dtv-act-person'
            label={label('salesUserId')}
            noun={t('dtvActivity.personNoun')}
            source={`${ACTIVITIES}/people`}
            icon={UserRound}
            tone='orange'
            emptyText={t('dtvActivity.me')}
            value={draft.salesUserId}
            selected={
              draft.salesUserId
                ? { code: '', name: draft.salesUserName, active: true }
                : undefined
            }
            clearable
            disabled={busy}
            onChange={(id, option) =>
              set({ salesUserId: id, salesUserName: option?.name ?? '' })
            }
          />
        </FormField>
        <FormField
          id='dtv-act-day'
          label={label('day')}
          required
          error={ahead ? t('dtvActivity.notAhead') : missing(!draft.day)}
        >
          <DatePicker
            id='dtv-act-day'
            label={label('day')}
            value={draft.day}
            clearable={false}
            disabled={busy}
            className='w-full'
            onChange={(day) => set({ day })}
          />
        </FormField>
        <div className='grid grid-cols-2 items-start gap-4'>
          <FormField id='dtv-act-time' label={label('time')} required>
            <TimeInput
              id='dtv-act-time'
              label={label('time')}
              value={draft.time}
              disabled={busy}
              className='w-full'
              onChange={(time) => set({ time })}
            />
          </FormField>
          <FormField
            id='dtv-act-minutes'
            label={label('minutes')}
            error={
              minutes === undefined ? t('dtvActivity.minutesWrong') : undefined
            }
          >
            <Input
              id='dtv-act-minutes'
              inputMode='numeric'
              maxLength={4}
              value={draft.minutes}
              disabled={busy}
              aria-invalid={minutes === undefined || undefined}
              onChange={(event) => set({ minutes: event.target.value })}
            />
          </FormField>
        </div>
        <FormField
          id='dtv-act-place'
          className='col-span-full'
          label={label('place')}
        >
          <Input
            id='dtv-act-place'
            maxLength={255}
            value={draft.place}
            disabled={busy}
            onChange={(event) => set({ place: event.target.value })}
          />
        </FormField>
      </FormSection>
      <FormSection title={t('dtvActivity.parts.what')} columns={2}>
        <FormField
          id='dtv-act-content'
          className='col-span-full'
          label={label('content')}
          required
          error={missing(noContent)}
        >
          <Textarea
            id='dtv-act-content'
            rows={3}
            maxLength={4000}
            value={draft.content}
            disabled={busy}
            aria-invalid={Boolean(missing(noContent)) || undefined}
            onChange={(event) => set({ content: event.target.value })}
          />
        </FormField>
        {ACTIVITY_PAPERS.map((paper) => {
          const held = draft.papers[paper];
          return (
            <FormField
              key={paper}
              id={`dtv-act-${paper}`}
              label={t(`dtvActivity.papers.${paper}`)}
            >
              <CatalogPicker
                key={draft.customerId ?? ''}
                id={`dtv-act-${paper}`}
                label={t(`dtvActivity.papers.${paper}`)}
                noun={t(`dtvActivity.papers.${paper}`).toLowerCase()}
                source={`${ACTIVITIES}/papers`}
                query={{ paper, customerId: draft.customerId ?? '' }}
                icon={PAPER_ICONS[paper]}
                tone='orange'
                emptyText={
                  draft.customerId
                    ? undefined
                    : t('dtvActivity.papers.customerFirst')
                }
                value={held?.id ?? null}
                selected={
                  held
                    ? {
                        code: '',
                        name: held.label || t('dtvActivity.papers.hidden'),
                        active: true,
                      }
                    : undefined
                }
                clearable
                disabled={busy || !draft.customerId}
                onChange={(id, option) =>
                  set({
                    papers: {
                      ...draft.papers,
                      [paper]: id ? { id, label: option?.name ?? '' } : null,
                    },
                  })
                }
              />
            </FormField>
          );
        })}
        <FilesField files={files} busy={busy} onChange={setFiles} />
      </FormSection>
      <FormSection title={t('dtvActivity.parts.outcome')} columns={2}>
        <div className='col-span-full'>
          <SegmentedButtons
            ariaLabel={label('status')}
            value={draft.status}
            options={(['planned', 'done'] as const).map((value) => ({
              value,
              label: t(`dtvActivity.statuses.${value}`),
            }))}
            onChange={(status) => set({ status })}
          />
        </div>
        <OutcomeFields
          draft={draft}
          work={draft}
          done={done}
          canPlan={canPlan}
          tried={tried}
          busy={busy}
          onChange={set}
        />
      </FormSection>
    </FormDialog>
  );
}
