import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useNavigate, useOutletContext } from 'react-router';

import { refusalOf } from '#components/approval/model';
import { DrawerActions } from '#components/overlay';
import { RouteDrawer } from '#components/route-drawer';
import { Skeleton } from '#components/ui/skeleton';

import { ApproverField } from './approver-field.js';
import {
  approverShort,
  approverWho,
  useApproverEnv,
  whenSummary,
} from './approver-model.js';
import type { DefinitionOutlet } from './definition.js';
import {
  ConditionsEditor,
  FieldRow,
  type EditorContext,
} from './flow-parts.js';
import {
  conditionsSentence,
  draftProblems,
  isNumberField,
  newLevel,
  opsFor,
  toDefinition,
  type FlowCondition,
  type FlowLevel,
  type FlowSource,
} from './flow-model.js';

const sentenceCase = (text: string): string =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1);

/**
 * "Thêm trường hợp" (docs/design/lam-lai-5-module.md, "Quy trình duyệt"): the drawer that replaced the page "Luồng duyệt
 * mới". When the document is…, who approves: it makes a new row of the type's flows with that one step, named after the
 * condition. More steps are added in the row with its +. A case never starts with no step, which would approve at once.
 */
export default function ProcessCaseDrawer(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const submission = useSubmission();
  const outlet = useOutletContext<DefinitionOutlet>();
  const { detail } = outlet;
  const env = useApproverEnv(detail.type);
  const [conditions, setConditions] = useState<readonly FlowCondition[]>([]);
  const [source, setSource] = useState<FlowSource>({ kind: 'head', level: 1 });
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const doneRef = useRef(false);

  // One condition to fill at once: a money amount is what most approvals depend on, so that field comes first.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !env.fields.length) return;
    seeded.current = true;
    const field =
      env.fields.find((item) => item.name === 'grandTotal') ??
      env.fields.find(isNumberField) ??
      env.fields[0];
    setConditions([
      {
        field: field.name,
        op: opsFor(field).includes('gt') ? 'gt' : 'eq',
        value: '',
      },
    ]);
  }, [env.fields]);

  const level: FlowLevel = {
    ...newLevel(0, ''),
    groups: [
      {
        sources: [source],
        mode: 'one',
        whenEmpty: 'skip',
      },
    ],
  };
  const when = conditionsSentence(
    conditions,
    env.fields,
    t,
    env.sentenceNames,
    i18n.language,
    '',
  );
  const who = approverWho(source, env.fields, t, env.sentenceNames);
  const short = approverShort(source, env.fields, t, env.sentenceNames);
  const named: FlowLevel = {
    ...level,
    title:
      short.slice(0, 200) ||
      t('chungTu.process.step.defaultTitle', { index: 1 }),
  };
  const problems = draftProblems(
    {
      title: 'x',
      definition: { conditions, levels: [named] },
    },
    false,
  );
  const blocking = conditions.length === 0 || Object.keys(problems).length > 0;
  const context: EditorContext = {
    fields: env.fields,
    roles: env.roles,
    names: env.names,
    typeKey: detail.type,
    readOnly: false,
    problem: (path) => (tried ? problems[path] : undefined),
  };
  const typeTitle = t(detail.title, {
    defaultValue: detail.type,
  }).toLocaleLowerCase(i18n.language);

  async function save(): Promise<void> {
    setTried(true);
    setFailure(null);
    if (blocking) return;
    try {
      const response = await submission.run(
        {
          type: detail.type,
          title: sentenceCase(when).slice(0, 200),
          definition: toDefinition({ conditions, levels: [named] }),
        },
        (key, signal, json) =>
          api.request<{ data: { id: string } }>({
            path: 'approvals/flows',
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          }),
      );
      if (!response) return;
      toaster.show({
        type: 'success',
        title: t('quyTrinh5.case.created'),
      });
      doneRef.current = true;
      outlet.reload();
      void navigate({ pathname: outlet.closeTo.pathname, search: '' });
    } catch (error) {
      setFailure(t(refusalOf(error).key ?? 'process.admin.flows.failed'));
    }
  }

  return (
    <RouteDrawer
      title={t('quyTrinh5.case.title')}
      closeTo={outlet.closeTo}
      dirty={() => !doneRef.current && tried}
      footer={
        <DrawerActions
          primary={t('quyTrinh5.case.add')}
          busy={submission.submitting}
          onPrimary={() => void save()}
          error={failure}
          summary={
            conditions.length &&
            !Object.keys(problems).some((key) => key.startsWith('conditions.'))
              ? whenSummary({
                  type: typeTitle,
                  conditions,
                  fields: env.fields,
                  t,
                  names: env.sentenceNames,
                  locale: i18n.language,
                  who,
                })
              : undefined
          }
        />
      }
    >
      {!env.loaded ? (
        <div className='grid gap-3' aria-busy='true'>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-2/3' />
        </div>
      ) : (
        <div className='grid gap-5'>
          <FieldRow label={t('quyTrinh5.case.when')}>
            <ConditionsEditor
              conditions={conditions}
              onChange={setConditions}
              context={context}
              path='conditions'
              emptyText={t('quyTrinh5.case.pickCondition')}
              autoFocus
            />
          </FieldRow>
          <ApproverField
            source={source}
            onChange={setSource}
            context={context}
            path='levels.0.groups.0.sources.0'
          />
        </div>
      )}
    </RouteDrawer>
  );
}
