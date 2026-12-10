import { companyToday } from '#lib/company-day';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { DocBar } from '#components/document-form';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { useMediaQuery } from '#components/list-detail/layout';
import {
  OverlayHeader,
  TileLead,
  type OverlayFooterProps,
} from '#components/overlay';
import { RouteDialog } from '#components/route-dialog';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';
import { TouchSwitch } from '#components/touch-switch';
import { announceDataChange } from '#hooks/use-data-changes';
import { readErpSettings, type SettingGroup } from '#hooks/use-erp-settings';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { CATALOG_CONFIGS, type CatalogConfig } from './config.js';
import { focusFirstInvalid, useFormProblems } from './errors.js';
import { CatalogFields } from './fields.js';
import {
  createBody,
  draftOf,
  formFields,
  isBlankLine,
  prefillOf,
  problemsOf,
  untouchedProblems,
  type CatalogDraft,
} from './form-model.js';
import { useCatalogLinks } from './links.js';
import { catalogModule, type CatalogPlace } from './modules.js';

const MORE_KEY = 'catalogs.createMore';

/** Today as `yyyy-mm-dd` in the company's calendar. */
const todayText = (): string => companyToday();

function rememberedMore(): boolean {
  try {
    return window.localStorage.getItem(MORE_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberMore(value: boolean): void {
  try {
    window.localStorage.setItem(MORE_KEY, value ? '1' : '0');
  } catch {
    // A browser that keeps nothing only forgets the switch.
  }
}

interface Created {
  readonly id: string;
  readonly code: string;
}

function CreateForm({
  place,
  config,
  description,
}: {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly description: DocumentTypeDescription | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // The list's query goes back with the person; read once, as it stood when the form opened.
  const [search] = useState(() => {
    const kept = new URLSearchParams(params);
    kept.delete('under');
    return kept.size ? `?${kept}` : '';
  });
  const links = useCatalogLinks(place.module);
  const listPath =
    links.listPath(config.key) ?? `/${place.module}${place.path}`;
  const problemsText = useFormProblems(description);
  const submission = useSubmission();
  const rootRef = useRef<HTMLFieldSetElement>(null);
  const dialog = config.createAs === 'dialog';
  const tone = catalogModule(place.module).tone;
  // "Thêm con" on a tree's row names the parent in the address: it fills the parent field and the field stays fixed.
  const under = config.tree ? params.get('under') : null;
  const [defaults] = useState<Record<string, string>>(() => ({
    ...config.defaults,
    ...Object.fromEntries(
      (config.todayFields ?? []).map((name) => [name, todayText()]),
    ),
    ...Object.fromEntries(
      (config.fromParams ?? []).flatMap((name) =>
        params.get(name) ? [[name, params.get(name) ?? '']] : [],
      ),
    ),
    ...prefillOf(config, params.get('filter')),
    ...(under && config.tree ? { [config.tree.parent]: under } : {}),
  }));
  // Nothing typed yet is `undefined`: the form is then whatever the type's description starts it at.
  const [typed, setTyped] = useState<CatalogDraft>();
  const [start, setStart] = useState<Record<string, string>>(defaults);
  const [problems, setProblems] = useState<Record<string, ReactNode>>({});
  // A new customer, supplier or item starts with the group, territory and unit its settings name: ERPNext puts them in the new form
  // from `sysdefaults` (`startup/boot.py:19-20`) and the Stock Settings defaults.
  useEffect(() => {
    const wanted = SETTING_DEFAULTS[config.key];
    if (!wanted) return;
    let live = true;
    void readErpSettings(api, wanted.group).then((values) => {
      if (!live) return;
      setStart((held) => {
        const next = { ...held };
        for (const [field, setting] of Object.entries(wanted.fields)) {
          const value = values[setting];
          if (!next[field] && typeof value === 'string' && value)
            next[field] = value;
        }
        return next;
      });
    });
    return () => {
      live = false;
    };
  }, [api, config.key]);
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(rememberedMore);
  const dirtyRef = useRef(false);
  const touch = useMediaQuery('(pointer: coarse)');

  const initial = description
    ? draftOf(description, undefined, start)
    : undefined;
  const draft = typed ?? initial;
  const changed =
    description && typed && initial
      ? formFields(description)
          .filter(
            (field) =>
              (typed.values[field.name] ?? '') !==
              (initial.values[field.name] ?? ''),
          )
          .map((field) => t(field.title))
      : [];
  // A line table with something typed in it counts as one changed field, named by its heading.
  const changedLines = (description?.lines ?? [])
    .filter((line) =>
      (typed?.lines[line.key] ?? []).some((row) => !isBlankLine(row)),
    )
    .map((line) => t(line.title));
  const dirty = changed.length + changedLines.length > 0;

  function edit(next: CatalogDraft): void {
    dirtyRef.current = true;
    setTyped(next);
    // A field just filled in or retyped drops its error; the next save checks it again. A line's error follows it.
    setProblems((held) =>
      draft ? untouchedProblems(held, draft, next) : held,
    );
  }

  function reset(next: Record<string, string>): void {
    dirtyRef.current = false;
    setTyped(undefined);
    setStart(next);
    setProblems({});
    setFailure(undefined);
  }

  /** "Mã MH-001 đã có: Bút bi xanh." with a link to that record. */
  async function takenCode(code: string): Promise<ReactNode> {
    try {
      const { data } = await api.request<{
        data: { items: { id: string; name?: string }[] };
      }>({
        path: `documents/${config.key}/records`,
        query: {
          filter: JSON.stringify([{ field: 'code', op: 'eq', value: code }]),
          limit: 1,
        },
      });
      const found = data.items[0];
      if (found) {
        const path = links.recordPath(config.key, found.id);
        return (
          <>
            {t('catalogs.errors.codeTaken', { code, name: found.name ?? '' })}{' '}
            {path ? (
              <Link
                to={{ pathname: path, search }}
                className='font-medium underline underline-offset-4'
              >
                {t('catalogs.common.open')}
              </Link>
            ) : null}
          </>
        );
      }
    } catch {
      // The plain sentence below says enough.
    }
    return t('catalogs.errors.codeExists', { code });
  }

  /** `again`: the record is made and the form starts over for the next one (the drawer's "Tạo và thêm tiếp"). */
  async function submit(again = false): Promise<void> {
    if (!description || !draft || busy) return;
    setFailure(undefined);
    const found = problemsText.local(
      problemsOf(description, draft, (field) => t(field.title), config),
    );
    setProblems(found);
    if (Object.keys(found).length) {
      focusFirstInvalid(rootRef.current);
      return;
    }
    const path = `documents/${config.key}/records`;
    const body = createBody(description, draft);
    setBusy(true);
    let created: Created | undefined;
    try {
      created = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: Created }>({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      const fields: Record<string, ReactNode> =
        reason === 'NUMBER_TAKEN'
          ? { code: await takenCode(body.code ?? '') }
          : problemsText.server(error, draft);
      setProblems(fields);
      if (!Object.keys(fields).length)
        setFailure(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(`docs.errors.${reason}`, {
                defaultValue: t('catalogs.common.createFailed'),
              }),
        );
      setBusy(false);
      // The fields are locked until the form is drawn again.
      setTimeout(() => focusFirstInvalid(rootRef.current));
      return;
    }
    setBusy(false);
    if (!created) return;
    announceDataChange({ scopes: [`documents/${config.key}`] });
    const record = {
      pathname: `${listPath}/${encodeURIComponent(created.id)}`,
      search,
    };
    const title = t('catalogs.common.created', { code: created.code });
    if (again || (dialog && more)) {
      toaster.show({
        type: 'success',
        title,
        action: {
          label: t('catalogs.common.open'),
          onClick: () => void navigate(record),
        },
      });
      reset({
        ...defaults,
        ...Object.fromEntries(
          (config.keepOnCreateMore ?? []).map((name) => [
            name,
            draft.values[name] ?? '',
          ]),
        ),
      });
      setTimeout(() =>
        rootRef.current
          ?.querySelector<HTMLInputElement>('[data-field="name"] input')
          ?.focus(),
      );
      return;
    }
    dirtyRef.current = false;
    toaster.show({ type: 'success', title });
    await navigate(record, { replace: true });
  }

  // No `<form>`: the overlay would count it as unsaved even after the record was saved (`discard-guard.tsx`).
  function onKeyDown(event: KeyboardEvent): void {
    // The drawer's bar writes `Ctrl Enter`; a dialog's footer binds it itself, and `defaultPrevented` keeps one press from
    // making two records.
    if (
      event.key === 'Enter' &&
      (event.ctrlKey || event.metaKey) &&
      !event.defaultPrevented &&
      !dialog
    ) {
      event.preventDefault();
      void submit();
      return;
    }
    if (
      event.key !== 'Enter' ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.nativeEvent.isComposing ||
      !(event.target instanceof HTMLInputElement) ||
      event.target.getAttribute('role') === 'combobox'
    )
      return;
    event.preventDefault();
    void submit();
  }

  const errorCount = Object.keys(problems).length;
  // What "Tạo và thêm tiếp" carries over, named in the bar's note.
  const again = description
    ? (config.keepOnCreateMore ?? []).flatMap((name) => {
        const field = formFields(description).find(
          (item) => item.name === name,
        );
        return field ? [t(field.title).toLocaleLowerCase()] : [];
      })
    : [];
  const footer: OverlayFooterProps = {
    primary: {
      label: t(`catalogs.${config.key}.new`),
      busy,
      pendingLabel: t('catalogs.common.adding'),
      disabled: !description,
      onClick: () => void submit(),
    },
    changed: [...changed, ...changedLines],
    onUndo: () => reset(start),
    errorCount,
    extra: dialog ? (
      <TouchSwitch
        id='catalog-create-more'
        checked={more}
        onCheckedChange={(next) => {
          setMore(next);
          rememberMore(next);
        }}
        label={t('catalogs.common.createMore')}
        className='min-h-6 font-normal'
      />
    ) : undefined,
  };

  const title =
    draft?.values.name?.trim() || t(`catalogs.${config.key}.newTitle`);
  const body = (
    <fieldset
      ref={rootRef}
      disabled={busy}
      onKeyDown={onKeyDown}
      className='flex min-w-0 flex-col gap-4'
    >
      {failure ? (
        <Alert variant='destructive'>
          <CircleAlert />
          <AlertTitle>{failure}</AlertTitle>
        </Alert>
      ) : null}
      {description && draft ? (
        <CatalogFields
          place={place}
          config={config}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          mode='create'
          locked={under && config.tree ? [config.tree.parent] : undefined}
          idPrefix={`catalog-new-${place.key}`}
          // The form arrives after the overlay opened, which then left the focus on its ×. A touch screen stays
          // there: focusing a field would raise the keyboard over the form. The name leads: the code is assigned.
          autoFocus={touch ? undefined : 'name'}
        />
      ) : (
        <Skeleton className='h-24 w-full' />
      )}
    </fieldset>
  );
  const guard = () => dirtyRef.current && dirty;

  if (dialog)
    return (
      <RouteDialog
        title={t(`catalogs.${config.key}.newTitle`)}
        dirty={guard}
        size='md'
        header={
          <OverlayHeader
            lead={<TileLead icon={config.icon} tone={tone} />}
            eyebrow={t(`catalogs.${config.key}.new`)}
            title={title}
          />
        }
        status={footer}
      >
        {body}
      </RouteDialog>
    );
  return (
    <RouteDrawer
      title={t(`catalogs.${config.key}.newTitle`)}
      dirty={guard}
      bare
      expandable
      resizeKey={`documents.${config.key}`}
      className={DRAWER_WIDTH.record}
    >
      <div
        className='flex min-h-full flex-col'
        data-slot='catalog-create-drawer'
      >
        <DrawerCreateHead
          icon={config.icon}
          tone={tone}
          eyebrow={t(`catalogs.${config.key}.new`)}
          title={title}
        />
        <div className='flex-1 px-4 py-5 sm:px-6'>{body}</div>
        <div className='@container/doc sticky bottom-0 z-10'>
          <DocBar
            edited={changed.length + changedLines.length}
            errors={errorCount}
            onNextError={() => focusFirstInvalid(rootRef.current)}
            onDiscard={() => reset(start)}
            busy={busy}
            primary={{
              label: t(`catalogs.${config.key}.new`),
              shortcut: 'Ctrl Enter',
              onSelect: () => void submit(),
              disabled: !description,
            }}
            menu={[
              {
                key: 'again',
                label: t('catalogForm.create.again'),
                onSelect: () => void submit(true),
              },
            ]}
            shortcuts={false}
            summary={
              <span className='text-muted-foreground'>
                {again.length
                  ? t('catalogForm.create.keep', { fields: again.join(', ') })
                  : t('catalogForm.requiredNote')}
              </span>
            }
          />
        </div>
      </div>
    </RouteDrawer>
  );
}

/** The add drawer's head: the same lead and name as the dialog's, with the drawer's own buttons at its ends. */
function DrawerCreateHead({
  icon,
  tone,
  eyebrow,
  title,
}: {
  readonly icon: CatalogConfig['icon'];
  readonly tone: ReturnType<typeof catalogModule>['tone'];
  readonly eyebrow: string;
  readonly title: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={icon} tone={tone} size={40} />
      <div className='min-w-0 flex-1'>
        <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        <h2 className='font-heading text-lg font-semibold break-words'>
          {title}
        </h2>
      </div>
      {controls?.end}
    </header>
  );
}

function CatalogCreate({
  place,
  config,
}: {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
}): ReactElement {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${config.key}`,
  );
  return (
    <CreateForm
      place={place}
      config={config}
      description={described.data?.data}
    />
  );
}

/** The add form of one catalog under one module: a dialog, or a drawer for the long ones. */
/** The settings a new record's blank fields start from, by catalog: field of the form, then the setting that fills it. */
const SETTING_DEFAULTS: Readonly<
  Record<
    string,
    { group: SettingGroup; fields: Readonly<Record<string, string>> }
  >
> = {
  customer: {
    group: 'selling',
    fields: { customerGroup: 'customerGroup', territory: 'territory' },
  },
  supplier: { group: 'buying', fields: { supplierGroup: 'supplierGroup' } },
  item: { group: 'stock', fields: { itemGroup: 'itemGroup', uom: 'stockUom' } },
};

export function CatalogCreatePage({
  place,
}: {
  readonly place: CatalogPlace;
}): ReactElement {
  return <CatalogCreate place={place} config={CATALOG_CONFIGS[place.key]!} />;
}
