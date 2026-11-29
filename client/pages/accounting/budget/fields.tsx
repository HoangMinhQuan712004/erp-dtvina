import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { BudgetLink } from '#components/accounting-document/budget-notice';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocGrid,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';
import { recordPath } from '#components/record-page/model';
import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { ChoiceField } from '../../catalogs/inputs.js';
import { useScreenCells, type ScreenCells } from '../doc-screen/cells.js';
import { textOf } from '../doc-screen/text.js';
import type { ScreenFieldsProps } from '../doc-screen/types.js';
import { DimensionPicker } from '../dimensions/dimension-picker.js';
import { DimensionValueName } from '../dimensions/dimension-value-name.js';
import { useDimensions } from '../dimensions/use-dimensions.js';
import {
  ACTION_GROUPS,
  AFTER_APPROVAL_ACTIONS,
  AGAINST_CELLS,
  BUDGET_KEY,
  REVISION_LOCKED,
  type ActionGroup,
} from './model.js';
import { useRevisionOf } from './use-revision.js';

/**
 * The form of a budget in the order of budget.json: what it is against (a cost centre, a project or a dimension in use; the cell
 * that holds the value follows), the account, the fiscal years, how often the periods fall, the amount, "Distribute equally"; then
 * what happens when the budget is exceeded, four groups of a flag and two actions. A revision cannot change what it is against
 * (`read_only_depends_on: revision_of`). The two groups that need the Stock module (material request, purchase order) are locked
 * with their reason. The periods are their own tab.
 */
export function BudgetFields(props: ScreenFieldsProps): ReactElement {
  const { t } = useTranslation();
  const { description, draft, onChange, problems, idPrefix, bar, refs, record } = props;
  const editing = Boolean(onChange);
  const cells = useScreenCells({
    typeKey: BUDGET_KEY,
    description,
    draft,
    onChange,
    problems,
    refs,
    idPrefix,
  });
  const values = draft.values;
  const { active } = useDimensions();
  const against = values.budgetAgainst || 'costCenter';
  const revisionOf = textOf(record?.revisionOf) || values.revisionOf || '';
  const locked = revisionOf !== '';
  const status = textOf(record?.status);
  const revision = useRevisionOf(props.recordId, status === 'cancelled');

  const errors: DocError[] = Object.entries(problems).map(([path, message]) => ({
    field: path,
    label: `${cells.field(path) ? cells.label(path) : path}: ${message}`,
  }));

  const lockedHead = (name: string) =>
    locked && (REVISION_LOCKED as readonly string[]).includes(name);

  /** What the budget is against: the choices are the cost centre, the project and each dimension in use. */
  const againstOptions = [
    { value: 'costCenter', label: t('accounting.budget.options.budgetAgainst.costCenter') },
    { value: 'project', label: t('accounting.budget.options.budgetAgainst.project') },
    ...active.map((item) => ({ value: `dimension${item.slot}`, label: item.label })),
  ];
  const chosen = againstOptions.find((option) => option.value === against);
  const againstShown = chosen?.label ?? againstOptions[0]?.label ?? '';

  const valueCell = (): ReactNode => {
    const name = against;
    const held = values[name] ?? '';
    if (name === 'costCenter' || name === 'project')
      return cells.head(name, {
        span: 2,
        required: true,
        readOnly: lockedHead(name),
        label: chosen?.label,
      });
    // A dimension: its own picker; read, the record's name.
    const slot = Number(name.slice('dimension'.length));
    if (!editing && !held) return null;
    return (
      <DocField
        key={name}
        name={name}
        label={chosen?.label ?? name}
        required={editing}
        view={!editing}
        htmlFor={`${idPrefix}-${name}`}
        span={2}
        error={problems[name]}
      >
        {editing ? (
          <DimensionPicker
            slot={slot}
            id={`${idPrefix}-${name}`}
            label={chosen?.label ?? name}
            voucherType={BUDGET_KEY}
            value={held}
            onChange={(next) => cells.set(name, next)}
            disabled={lockedHead(name)}
            invalid={Boolean(problems[name])}
            clearable={false}
          />
        ) : (
          <p className='min-h-8 text-sm leading-8 break-words'>
            <DimensionValueName slot={slot} voucherType={BUDGET_KEY} value={held} />
          </p>
        )}
      </DocField>
    );
  };

  const changeAgainst = (next: string): void => {
    // ERPNext `set_null_value`: the other kinds' values are not kept.
    cells.setMany({
      budgetAgainst: next,
      ...Object.fromEntries(AGAINST_CELLS.map((cell) => [cell, ''])),
    });
  };

  return (
    <DocumentFrame
      strip={editing ? <DocErrorStrip errors={errors} /> : null}
      top={
        <div className='grid min-w-0 gap-5'>
          {revisionOf || revision ? (
            <div className='grid gap-1 text-sm' data-slot='budget-revision'>
              {revisionOf ? (
                <p className='flex flex-wrap items-center gap-x-2'>
                  <span className='text-muted-foreground'>
                    {t('accounting.budgetScreen.revisionOf')}
                  </span>
                  <BudgetLink id={revisionOf} />
                </p>
              ) : null}
              {revision ? (
                <p className='flex flex-wrap items-center gap-x-2'>
                  <span className='text-muted-foreground'>
                    {t('accounting.budgetScreen.revisedTo')}
                  </span>
                  <BudgetLink id={revision} />
                </p>
              ) : null}
            </div>
          ) : null}
          <DocGrid>
            {editing ? (
              <DocField
                name='budgetAgainst'
                label={cells.label('budgetAgainst')}
                required
                htmlFor={`${idPrefix}-budgetAgainst`}
                span={2}
                error={problems.budgetAgainst}
              >
                <ChoiceField
                  id={`${idPrefix}-budgetAgainst`}
                  label={cells.label('budgetAgainst')}
                  value={against}
                  options={againstOptions}
                  disabled={lockedHead('budgetAgainst')}
                  onChange={changeAgainst}
                />
              </DocField>
            ) : (
              <DocField
                name='budgetAgainst'
                label={cells.label('budgetAgainst')}
                view
                htmlFor={`${idPrefix}-budgetAgainst`}
                span={2}
              >
                <p className='min-h-8 text-sm leading-8'>{againstShown}</p>
              </DocField>
            )}
            {valueCell()}
            {cells.head('account', {
              span: 2,
              required: true,
              readOnly: lockedHead('account'),
            })}
            {cells.head('fromFiscalYear', {
              // Half a row: at a quarter the placeholder "Chọn năm tài chính" was cut off at 768.
              span: 2,
              required: true,
              readOnly: lockedHead('fromFiscalYear'),
            })}
            {cells.head('toFiscalYear', {
              // Half a row: at a quarter the placeholder "Chọn năm tài chính" was cut off at 768.
              span: 2,
              required: true,
              readOnly: lockedHead('toFiscalYear'),
            })}
            {cells.head('distributionFrequency', {
              span: 2,
              required: true,
              readOnly: lockedHead('distributionFrequency'),
            })}
            {cells.head('budgetAmount', { span: 2, unit: 'money', required: true })}
            {cells.headSwitch('distributeEqually', { span: 2 })}
          </DocGrid>
          <ControlSection
            cells={cells}
            editing={editing}
            idPrefix={idPrefix}
            record={record}
            recordId={props.recordId}
            status={status}
            onReload={props.onReload}
          />
        </div>
      }
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onNextError={() => {
              const first = errors[0];
              if (first) focusDocField(first.field);
            }}
            onDiscard={bar.onDiscard}
            busy={bar.busy}
            primary={{
              label: t('accounting.budgetScreen.save'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
            menu={
              bar.onSaveApprove
                ? [
                    {
                      key: 'approve',
                      label: t('accounting.budgetScreen.saveApprove'),
                      shortcut: 'Ctrl Shift S',
                      onSelect: bar.onSaveApprove,
                    },
                  ]
                : []
            }
          />
        ) : undefined
      }
    />
  );
}

/**
 * "Khi vượt ngân sách": the four groups of budget.json's control actions. Drafted: every flag and action can be set (the two
 * groups of the Stock module are locked). Approved: only the six actions of the material request, the purchase order and the actual
 * expense can change, in a save of their own (`allow_on_submit`). Cancelled, or read by someone who may not change it: words only.
 */
function ControlSection({
  cells,
  editing,
  idPrefix,
  record,
  recordId,
  status,
  onReload,
}: {
  readonly cells: ScreenCells;
  readonly editing: boolean;
  readonly idPrefix: string;
  readonly record?: Readonly<Record<string, unknown>>;
  readonly recordId?: string;
  readonly status: string;
  readonly onReload?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const groups = editing
    ? ACTION_GROUPS
    : ACTION_GROUPS.filter((group) => cells.values[group.flag] === 'true');
  // `permissions.update` is false for any approved document, so it cannot gate this: like the journal's "Sửa sau khi duyệt", the
  // block is offered on an approved budget and the server refuses a person without the right (the save shows that answer).
  const afterApproval = !editing && status === 'approved';
  if (!groups.length) return null;
  return (
    <section className='grid gap-3' data-slot='budget-control'>
      <h3 className='text-sm font-medium'>{t('accounting.budgetScreen.control')}</h3>
      {afterApproval && recordId && record ? (
        <AfterApprovalActions
          groups={groups}
          idPrefix={idPrefix}
          record={record}
          recordId={recordId}
          cells={cells}
          onReload={onReload}
        />
      ) : (
        <div className='grid gap-3 @min-[40rem]/doc:grid-cols-2'>
          {groups.map((group) => (
            <GroupBlock key={group.key} group={group} cells={cells} editing={editing} />
          ))}
        </div>
      )}
    </section>
  );
}

/** One group: its flag as the heading, and the two actions while the flag is on. */
function GroupBlock({
  group,
  cells,
  editing,
}: {
  readonly group: ActionGroup;
  readonly cells: ScreenCells;
  readonly editing: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const on = cells.values[group.flag] === 'true';
  const title = t(`accounting.budgetScreen.groups.${group.key}`);
  return (
    <div
      data-slot='budget-action-group'
      data-group={group.key}
      className='grid content-start gap-3 rounded-lg border p-3'
    >
      {editing ? (
        <div className='grid gap-1'>
          {cells.headSwitch(group.flag, {
            label: title,
            readOnly: group.needsStock,
          })}
          {group.needsStock ? (
            <p className='flex items-center gap-1.5 text-[13px] text-muted-foreground'>
              <Lock aria-hidden className='size-3.5 shrink-0' />
              {t('accounting.budgetScreen.needStock')}
            </p>
          ) : null}
          {group.key === 'cumulative' ? (
            <p className='text-[13px] text-muted-foreground'>
              {t('accounting.budgetScreen.cumulativeNote')}
            </p>
          ) : null}
        </div>
      ) : (
        <p className='text-sm font-medium'>{title}</p>
      )}
      {on ? (
        <div className='grid gap-3'>
          {cells.head(group.annual, {
            label: t('accounting.budgetScreen.actionAnnual'),
            span: 1,
            keepEmpty: false,
          })}
          {cells.head(group.monthly, {
            label: t('accounting.budgetScreen.actionMonthly'),
            span: 1,
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * An approved budget: the three groups that can still change, the six actions as choices and their own save. The cells are read from
 * the record, so a save that is refused leaves them as typed and a save that works reads the budget again.
 */
function AfterApprovalActions({
  groups,
  idPrefix,
  record,
  recordId,
  cells,
  onReload,
}: {
  readonly groups: readonly ActionGroup[];
  readonly idPrefix: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly recordId: string;
  readonly cells: ScreenCells;
  readonly onReload?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const stored = (name: string): string => textOf(record[name]);
  const [held, setHeld] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(record);
  if (seen !== record) {
    setSeen(record);
    setHeld({});
  }
  const current = (name: string): string => held[name] ?? stored(name);
  const changed = AFTER_APPROVAL_ACTIONS.filter((name) => current(name) !== stored(name));
  const cumulative = groups.find((group) => group.key === 'cumulative');

  async function save(): Promise<void> {
    if (!changed.length || busy) return;
    setBusy(true);
    const path = recordPath(BUDGET_KEY, recordId);
    const body = {
      values: Object.fromEntries(changed.map((name) => [name, current(name)])),
    };
    try {
      const done = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!done) return;
      toaster.show({ type: 'success', title: t('accounting.budgetScreen.afterApprovalSaved') });
      announceDataChange({ scopes: [`documents/${BUDGET_KEY}`] });
      onReload?.();
    } catch (error) {
      settleSubmission(submission, error);
      toaster.show({ type: 'error', title: t('accounting.budgetScreen.afterApprovalFailed') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className='grid gap-3' data-slot='budget-after-approval'>
      <div className='grid gap-3 @min-[40rem]/doc:grid-cols-2'>
        {groups
          .filter((group) => group.key !== 'cumulative')
          .map((group) => (
            <div
              key={group.key}
              data-slot='budget-action-group'
              data-group={group.key}
              className='grid content-start gap-3 rounded-lg border p-3'
            >
              <p className='text-sm font-medium'>
                {t(`accounting.budgetScreen.groups.${group.key}`)}
              </p>
              <div className='grid gap-3'>
                {[
                  ['annual', group.annual],
                  ['monthly', group.monthly],
                ].map(([kind, name]) => (
                  <DocField
                    key={name}
                    name={name}
                    label={t(
                      kind === 'annual'
                        ? 'accounting.budgetScreen.actionAnnual'
                        : 'accounting.budgetScreen.actionMonthly',
                    )}
                    htmlFor={`${idPrefix}-${name}`}
                  >
                    <ChoiceField
                      id={`${idPrefix}-${name}`}
                      label={cells.label(name)}
                      value={current(name)}
                      options={(cells.field(name)?.options ?? []).map((option) => ({
                        value: option.value,
                        label: t(option.title),
                      }))}
                      onChange={(next) => setHeld((was) => ({ ...was, [name]: next }))}
                    />
                  </DocField>
                ))}
              </div>
            </div>
          ))}
        {cumulative ? (
          <GroupBlock group={cumulative} cells={cells} editing={false} />
        ) : null}
      </div>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <p className='min-w-0 text-[13px] text-muted-foreground'>
          {t('accounting.budgetScreen.afterApprovalHint')}
        </p>
        <Button
          type='button'
          className='pointer-coarse:min-h-11'
          disabled={!changed.length || busy}
          data-action='budget-actions-save'
          onClick={() => void save()}
        >
          {t('accounting.budgetScreen.afterApprovalSave')}
        </Button>
      </div>
    </div>
  );
}

