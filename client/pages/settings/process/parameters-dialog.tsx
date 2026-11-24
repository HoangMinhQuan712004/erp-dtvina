import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';

import { refusalOf } from '#components/approval/model';
import { OverlayHeader, TileLead } from '#components/overlay';
import { cn } from 'cn';
import { Workflow } from 'lucide-react';
import { RouteDialog } from '#components/route-dialog';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';

import { typePath, type ProcessParameter } from './data.js';
import type { DefinitionOutlet } from './definition.js';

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
export default function ProcessParametersDialog(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const { detail, reload, closeTo } = useOutletContext<DefinitionOutlet>();
  const [search] = useSearchParams();
  const focus = (search.get('focus') ?? '').split(',').filter(Boolean);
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
      void navigate(closeTo, { replace: true });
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

  const hint = t('process.admin.parameters.hint', {
    type: t(detail.title, { defaultValue: detail.type }),
  });
  return (
    <RouteDialog
      title={t('process.admin.parameters.title')}
      size='lg'
      description={hint}
      header={
        <OverlayHeader
          lead={<TileLead icon={Workflow} tone='lime' />}
          eyebrow={t('process.admin.parameters.title')}
          title={t(detail.title, { defaultValue: detail.type })}
          description={hint}
        />
      }
      status={{
        primary: {
          label: t('process.admin.parameters.save'),
          form: formId,
          busy,
          pendingLabel: t('settings.saving'),
        },
        changed: dirty ? [t('process.admin.parameters.title')] : [],
        note: hint,
        onCancel: () => void navigate(closeTo),
      }}
      closeTo={closeTo}
      dirty={dirty && !busy}
    >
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
                  <Label htmlFor={id} className='break-words'>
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
                    aria-describedby={`${id}-hint`}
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
              <p
                id={`${id}-hint`}
                className={cn(
                  'text-sm',
                  problem ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {problem
                  ? t(
                      problem.key,
                      (problem.values ?? {}) as Record<string, unknown>,
                    )
                  : [
                      parameter.description ? t(parameter.description) : null,
                      parameter.min !== undefined && parameter.max !== undefined
                        ? t('process.admin.parameters.rangeHint', {
                            min: parameter.min,
                            max: parameter.max,
                          })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' ')}
              </p>
            </div>
          );
        })}
        <p className='text-sm text-muted-foreground'>
          {t('process.admin.parameters.onlyNew')}
        </p>
        {error ? (
          <div
            role='alert'
            className='flex flex-wrap items-center gap-2 text-sm text-destructive'
          >
            <span className='min-w-0 flex-1'>{t(error.key)}</span>
            {error.conflict ? (
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => {
                  reload();
                  void navigate(closeTo, { replace: true });
                }}
              >
                {t('process.admin.parameters.reload')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </form>
    </RouteDialog>
  );
}
