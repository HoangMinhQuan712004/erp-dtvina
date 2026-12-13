import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';

import { refusalOf } from '#components/approval/model';
import { DrawerActions } from '#components/overlay';
import { cn } from 'cn';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';

import { useListData } from '#hooks/use-list-data';

import {
  parameterValue,
  typePath,
  type ParameterVersion,
  type ProcessParameter,
} from './data.js';
import type { DefinitionOutlet } from './design-outlet.js';

type Draft = Record<string, string | boolean>;

function draftOf(parameters: readonly ProcessParameter[]): Draft {
  return Object.fromEntries(
    parameters.map((item) => [
      item.name,
      typeof item.value === 'boolean' ? item.value : String(item.value),
    ]),
  );
}

/** The problem of one number in the draft, as a translation key and its values; none when it fits. */
function problemOf(
  parameter: ProcessParameter,
  value: string | boolean,
): { key: string; values?: object } | null {
  if (typeof value === 'boolean') return null;
  if (value.trim() === '') return { key: 'process.admin.parameters.required' };
  const number = Number(value);
  if (!Number.isFinite(number))
    return { key: 'process.admin.parameters.notNumber' };
  if (
    parameter.type !== 'number' &&
    parameter.type !== 'percent' &&
    !Number.isInteger(number)
  )
    return { key: 'process.admin.parameters.whole' };
  if (
    (parameter.min !== undefined && number < parameter.min) ||
    (parameter.max !== undefined && number > parameter.max)
  )
    return {
      key: 'process.admin.parameters.range',
      values: { min: parameter.min, max: parameter.max },
    };
  return null;
}

/**
 * Editing a type's parameters (process.md, "Tham số"): every value of the type in one form, the ones the diagram's step
 * named (`?focus=`) first and focused. Saving makes a new version that only new documents take; a newer version saved
 * meanwhile answers 409 and the dialog offers to read it again.
 */
export default function ProcessParametersDialog({
  inline,
  focus: focused,
}: {
  /** On the page's own tab (Trạng thái) instead of a drawer: the type, how to read it again, and which values to put first. */
  readonly inline?: {
    readonly detail: DefinitionOutlet['detail'];
    readonly reload: () => void;
  };
  readonly focus?: readonly string[];
} = {}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const outlet = useOutletContext<DefinitionOutlet | undefined>();
  const detail = inline?.detail ?? outlet!.detail;
  const reload = inline?.reload ?? outlet!.reload;
  const closeTo = outlet?.closeTo ?? { pathname: '.', search: '' };
  const [search] = useSearchParams();
  const focus =
    focused ?? (search.get('focus') ?? '').split(',').filter(Boolean);
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(() => draftOf(detail.parameters));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ key: string; conflict: boolean } | null>(
    null,
  );
  const firstRef = useRef<HTMLInputElement | HTMLButtonElement | null>(null);
  const ordered = [
    ...detail.parameters.filter((item) => focus.includes(item.name)),
    ...detail.parameters.filter((item) => !focus.includes(item.name)),
  ];
  const saved = draftOf(detail.parameters);
  const dirty = Object.keys(draft).some((name) => draft[name] !== saved[name]);
  const problems = Object.fromEntries(
    detail.parameters.map((item) => [
      item.name,
      problemOf(item, draft[item.name] ?? ''),
    ]),
  );
  const invalid = Object.values(problems).some(Boolean);

  useEffect(() => {
    firstRef.current?.focus();
  }, []);

  async function save(): Promise<void> {
    setTried(true);
    if (invalid) return;
    setBusy(true);
    setError(null);
    try {
      await api.request({
        path: `${typePath(detail.type)}/parameters`,
        method: 'PUT',
        json: {
          values: Object.fromEntries(
            detail.parameters.map((item) => {
              const value = draft[item.name];
              return [
                item.name,
                typeof value === 'boolean' ? value : Number(value),
              ];
            }),
          ),
          expectedVersion: detail.parameterVersion?.version ?? 0,
        },
      });
      toaster.show({
        type: 'success',
        title: t('process.admin.parameters.saved'),
      });
      reload();
      if (!inline) void navigate(closeTo, { replace: true });
    } catch (failure) {
      const refusal = refusalOf(failure);
      setError({
        key:
          refusal.status === 409
            ? 'process.admin.parameters.conflict'
            : (refusal.key ?? 'process.admin.parameters.failed'),
        conflict: refusal.status === 409,
      });
    } finally {
      setBusy(false);
    }
  }

  const footerNode = (
    <DrawerActions
      primary={t('process.admin.parameters.save')}
      form={formId}
      busy={busy}
      error={
        error ? (
          <span className='flex flex-wrap items-center gap-2'>
            <span className='min-w-0 flex-1'>{t(error.key)}</span>
            {error.conflict ? (
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => {
                  reload();
                  if (!inline) void navigate(closeTo, { replace: true });
                }}
              >
                {t('process.admin.parameters.reload')}
              </Button>
            ) : null}
          </span>
        ) : undefined
      }
    />
  );
  const bodyNode = (
    <>
      <form
        id={formId}
        className='grid gap-4'
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {ordered.map((parameter, index) => {
          const id = `${formId}-${parameter.name}`;
          const value = draft[parameter.name];
          const problem = tried ? problems[parameter.name] : null;
          const focused = focus.includes(parameter.name);
          const assign = (
            element: HTMLInputElement | HTMLButtonElement | null,
          ) => {
            if (index === 0) firstRef.current = element;
          };
          return (
            <div
              key={parameter.name}
              className={cn(
                'grid gap-2 rounded-md p-2',
                focused && 'bg-accent/50 ring-1 ring-ring',
              )}
            >
              {typeof value === 'boolean' ? (
                <div className='flex min-h-11 items-center justify-between gap-3'>
                  <Label htmlFor={id} className='min-w-0 break-words'>
                    {t(parameter.title, { defaultValue: parameter.name })}
                  </Label>
                  <Switch
                    id={id}
                    ref={assign}
                    checked={value}
                    onCheckedChange={(checked) =>
                      setDraft((old) => ({ ...old, [parameter.name]: checked }))
                    }
                  />
                </div>
              ) : (
                <>
                  <Label
                    htmlFor={id}
                    title={
                      parameter.description
                        ? t(parameter.description)
                        : undefined
                    }
                    className='break-words'
                  >
                    {t(parameter.title, { defaultValue: parameter.name })}
                  </Label>
                  <Input
                    id={id}
                    ref={assign}
                    inputMode={
                      parameter.type === 'number' ||
                      parameter.type === 'percent'
                        ? 'decimal'
                        : 'numeric'
                    }
                    value={value ?? ''}
                    aria-invalid={Boolean(problem)}
                    aria-describedby={problem ? `${id}-hint` : undefined}
                    onChange={(event) =>
                      setDraft((old) => ({
                        ...old,
                        [parameter.name]: event.target.value,
                      }))
                    }
                    className='pointer-coarse:min-h-11'
                  />
                </>
              )}
              {problem ? (
                <p id={`${id}-hint`} className='text-sm text-destructive'>
                  {t(
                    problem.key,
                    (problem.values ?? {}) as Record<string, unknown>,
                  )}
                </p>
              ) : null}
            </div>
          );
        })}
      </form>
      <ParameterVersions type={detail.type} parameters={detail.parameters} />
    </>
  );
  return inline ? (
    <div className='grid max-w-xl gap-4' data-flow-parameters=''>
      {bodyNode}
      <div>{footerNode}</div>
    </div>
  ) : (
    <RouteDrawer
      title={t('process.admin.parameters.title')}
      closeTo={closeTo}
      dirty={dirty && !busy}
      footer={footerNode}
    >
      {bodyNode}
    </RouteDrawer>
  );
}

/** The earlier saves of the type's values, newest first, shown only when there are some (it was a block of the page). */
function ParameterVersions({
  type,
  parameters,
}: {
  readonly type: string;
  readonly parameters: readonly ProcessParameter[];
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const versions = useListData<{ data: readonly ParameterVersion[] }>(
    `${typePath(type)}/parameters`,
  );
  const items = versions.data?.data ?? [];
  if (items.length === 0) return null;
  return (
    <section className='mt-6 grid gap-2 border-t pt-4'>
      <h3 className='text-sm font-semibold'>
        {t('process.admin.parameters.versions')}
      </h3>
      <ol className='grid gap-2'>
        {items.map((version) => (
          <li key={version.id} className='grid gap-0.5 text-sm'>
            <span className='flex flex-wrap items-baseline gap-2'>
              <span className='font-medium'>
                {t('process.admin.parameters.versionN', {
                  version: version.version,
                })}
              </span>
              <time
                className='text-xs text-muted-foreground'
                dateTime={version.savedAt}
              >
                {new Date(version.savedAt).toLocaleString(i18n.language, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </time>
            </span>
            <span className='text-xs break-words text-muted-foreground'>
              {parameters
                .filter(
                  (parameter) => version.values[parameter.name] !== undefined,
                )
                .map(
                  (parameter) =>
                    `${t(parameter.title, { defaultValue: parameter.name })}: ${parameterValue(parameter, version.values[parameter.name], t, i18n.language)}`,
                )
                .join('; ')}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
