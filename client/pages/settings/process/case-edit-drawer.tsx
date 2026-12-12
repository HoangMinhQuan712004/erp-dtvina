import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useRef, useState, type ReactElement } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router';

import { refusalOf } from '#components/approval/model';
import { DrawerActions } from '#components/overlay';
import { RouteDrawer } from '#components/route-drawer';
import { StatusBadge } from '#components/status-badge';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import { useApproverEnv } from './approver-model.js';
import type { DefinitionOutlet } from './definition.js';
import {
  draftProblems,
  toDefinition,
  type FlowCondition,
  type FlowDetail,
} from './flow-model.js';
import {
  ConditionsEditor,
  FieldRow,
  type EditorContext,
} from './flow-parts.js';

/**
 * "Sửa trường hợp" (`cases/:flowId`): what belongs to the whole flow rather than to one step, in the same drawer frame as
 * "Thêm trường hợp": its name, when it applies (not for "Mọi chứng từ", which applies to every document) and the saved
 * versions, each with a read-only view. Active or paused and the order live in the row's ⋮ menu; steps in the chain.
 */
export default function ProcessCaseEditDrawer(): ReactElement {
  const { t, i18n } = useTranslation();
  const outlet = useOutletContext<DefinitionOutlet>();
  const { flowId = '' } = useParams();
  const detail = useListData<{ data: FlowDetail }>(
    `approvals/flows/${encodeURIComponent(flowId)}`,
  );
  const env = useApproverEnv(outlet.detail.type);
  const flow = detail.data?.data;
  if (!flow || !env.loaded)
    return (
      <RouteDrawer
        title={t('quyTrinh5.case.editTitle')}
        closeTo={outlet.closeTo}
      >
        <div className='grid gap-3' aria-busy='true'>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-2/3' />
        </div>
      </RouteDrawer>
    );
  return (
    <CaseEditForm
      key={flow.id}
      flow={flow}
      env={env}
      outlet={outlet}
      locale={i18n.language}
    />
  );
}

function CaseEditForm({
  flow,
  env,
  outlet,
  locale,
}: {
  readonly flow: FlowDetail;
  readonly env: ReturnType<typeof useApproverEnv>;
  readonly outlet: DefinitionOutlet;
  readonly locale: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const submission = useSubmission();
  const [title, setTitle] = useState(flow.title);
  const [conditions, setConditions] = useState<readonly FlowCondition[]>(
    flow.definition.conditions,
  );
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const doneRef = useRef(false);
  const initial = useRef(JSON.stringify([title, conditions]));
  const problems = draftProblems(
    {
      title: title.trim() || 'x',
      definition: { conditions, levels: flow.definition.levels },
    },
    flow.isDefault,
  );
  const mine = Object.keys(problems).filter(
    (key) => key === 'title' || key.startsWith('conditions'),
  );
  const blocking = mine.length > 0 || !title.trim();
  const context: EditorContext = {
    fields: env.fields,
    roles: env.roles,
    names: env.names,
    typeKey: outlet.detail.type,
    readOnly: false,
    problem: (path) => (tried ? problems[path] : undefined),
  };

  async function save(): Promise<void> {
    setTried(true);
    setFailure(null);
    if (blocking) return;
    try {
      const done = await submission.run(
        {
          path: `approvals/flows/${encodeURIComponent(flow.id)}`,
          json: {
            title: title.trim().slice(0, 200),
            definition: toDefinition({
              conditions,
              levels: flow.definition.levels,
            }),
            expectedVersion: flow.version,
          },
        },
        (key, signal, input) =>
          api
            .request({
              path: input.path,
              method: 'PATCH',
              json: input.json,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(() => true),
      );
      if (!done) return;
      toaster.show({ type: 'success', title: t('quyTrinh5.case.saved') });
      doneRef.current = true;
      outlet.reload();
      void navigate({ pathname: outlet.closeTo.pathname, search: '' });
    } catch (error) {
      setFailure(t(refusalOf(error).key ?? 'process.admin.flows.failed'));
    }
  }

  return (
    <RouteDrawer
      title={t('quyTrinh5.case.editTitle')}
      closeTo={outlet.closeTo}
      dirty={() =>
        !doneRef.current &&
        JSON.stringify([title, conditions]) !== initial.current
      }
      footer={
        <DrawerActions
          primary={t('quyTrinh5.save')}
          busy={submission.submitting}
          onPrimary={() => void save()}
          error={failure}
        />
      }
    >
      <div className='grid gap-5'>
        <FieldRow
          label={t('process.admin.flow.name')}
          error={
            tried && !title.trim()
              ? 'process.admin.flow.problems.title'
              : undefined
          }
        >
          <Input
            value={title}
            maxLength={200}
            aria-label={t('process.admin.flow.name')}
            aria-invalid={(tried && !title.trim()) || undefined}
            onChange={(event) => setTitle(event.target.value)}
            className='pointer-coarse:min-h-11'
          />
        </FieldRow>
        {flow.isDefault ? null : (
          <FieldRow label={t('quyTrinh5.case.when')}>
            <ConditionsEditor
              conditions={conditions}
              onChange={setConditions}
              context={context}
              path='conditions'
              emptyText={t('process.admin.flow.condition.always')}
            />
          </FieldRow>
        )}
        {flow.versions.length ? (
          <FieldRow label={t('process.admin.flow.versions')}>
            <ul className='grid gap-1'>
              {flow.versions.map((item) => (
                <li
                  key={item.id}
                  className='grid min-h-9 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 text-sm pointer-coarse:min-h-11'
                >
                  <span className='font-medium tabular-nums'>
                    {t('quyTrinh5.case.versionNumber', { n: item.version })}
                  </span>
                  <span className='flex min-w-0 flex-wrap gap-x-4 text-muted-foreground'>
                    <span className='tabular-nums'>
                      {new Date(item.savedAt).toLocaleString(locale, {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </span>
                    {item.savedByName ? <span>{item.savedByName}</span> : null}
                  </span>
                  {item.version === flow.version ? (
                    <StatusBadge tone='info' size='sm' dot={false}>
                      {t('quyTrinh5.case.currentVersion')}
                    </StatusBadge>
                  ) : (
                    <Link
                      className='text-primary hover:underline'
                      relative='path'
                      to={{
                        pathname: `../../../../flows/${encodeURIComponent(flow.id)}`,
                        search: `?type=${encodeURIComponent(flow.type)}&version=${item.version}`,
                      }}
                    >
                      {t('quyTrinh5.case.viewVersion')}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </FieldRow>
        ) : null}
      </div>
    </RouteDrawer>
  );
}
