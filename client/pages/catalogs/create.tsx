import { companyToday } from '#lib/company-day';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, CircleAlert } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { DocBar } from '#components/document-form';
import { refusalData } from '#lib/refusal-metadata';
import { DocCurrencyProvider } from '../../hooks/doc-currency.js';
import { useDrawerHeadControls } from '#components/drawer-head';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { HeadTile } from '#components/head-tile';
import { useMediaQuery } from '#components/list-detail/layout';
import {
  FormDialog,
  OverlayHeader,
  TileLead,
  type OverlayFooterProps,
} from '#components/overlay';
import { RouteDialog } from '#components/route-dialog';
import { RouteDrawer } from '#components/route-drawer';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Kbd } from '#components/ui/kbd';
import { Skeleton } from '#components/ui/skeleton';
import { TouchSwitch } from '#components/touch-switch';
import { useFeatureOff } from '#lib/features';
import { RoutingShortForm } from '../manufacturing/short/routing-form.js';
import {
  isShopCatalog,
  shopShortConfig,
  shopShortDescription,
} from '../manufacturing/short/shop-config.js';
import { useDraftPhoto, useSendAfterCreate } from '#components/item-photo';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import type { CatalogConfig } from './config.js';
import { useCatalogConfig } from './visible-config.js';
import { focusFirstInvalid, useFormProblems } from './errors.js';
import { CatalogFields } from './fields.js';
import { ItemShortDialog } from './item-short-dialog.js';
import { ItemShortForm } from './item-short.js';
import { CustomerShortForm } from './customer-short.js';
import { PartyKindPicker } from './party-short.js';
import { SupplierShortForm } from './supplier-short.js';
import { CATALOG_PARTS } from './parts.js';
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
import { GroupDialog } from './group-dialog/index.js';
import { isBoxCatalog, isSmallCatalog } from './group-dialog/model.js';
import { SmallDialog } from './small-dialog.js';
import { useCatalogLinks } from './links.js';
import { catalogModule, type CatalogPlace } from './modules.js';
import { readSettingDefaults, SETTING_DEFAULTS } from './setting-defaults.js';
import { useVisibleDescription } from '#lib/visible-type';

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
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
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
  // The short item form (chủ dự án 2026-12-22): a dialog of two columns with its own head and foot.
  const shortEntry = useFeatureOff('fullEntry');
  const shortItem = shortEntry && config.key === 'item';
  // A workstation or an operation of a short project is a small box of its own (sx-moi-tram-cong-doan).
  const shopShort = shortEntry && isShopCatalog(config.key);
  const shortRouting = shortEntry && config.key === 'routing';
  const shortSupplier = shortEntry && config.key === 'supplier';
  const shortCustomer = shortEntry && config.key === 'customer';
  const PartyForm = shortCustomer
    ? CustomerShortForm
    : shortSupplier
      ? SupplierShortForm
      : undefined;
  // The picture is held here until the item exists, then sent; only the short item form has the box.
  const photo = useDraftPhoto();
  const sendPhotoOf = useSendAfterCreate();
  const dialog = config.createAs === 'dialog';
  // A place of equipment belongs to Tài sản in the menu, whatever module owns the catalog.
  const tone =
    place.key === 'location' ? 'violet' : catalogModule(place.module).tone;
  // "Thêm con" on a tree's row names the parent in the address: it fills the parent field and the field stays fixed.
  const under = config.tree ? params.get('under') : null;
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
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
  // A new customer, supplier or item starts with the values its settings name (`setting-defaults.ts`).
  useEffect(() => {
    if (!SETTING_DEFAULTS[config.key]) return;
    let live = true;
    void readSettingDefaults(api, config.key).then((values) => {
      if (!live) return;
      setStart((held) => {
        const next = { ...held };
        for (const [field, value] of Object.entries(values))
          if (!next[field]) next[field] = value;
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
            : t(`docs.errors.${reason}`, { ...refusalData(error),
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
    if (shortItem)
      sendPhotoOf(created.id, draft.values.name?.trim() ?? '', photo.file);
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
      photo.clear();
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
  const Preview = CATALOG_PARTS[config.key]?.Preview;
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
      {description && draft && PartyForm ? (
        <PartyForm
          place={place}
          config={config}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          mode='create'
          idPrefix={`catalog-new-${place.key}`}
          autoFocus={touch ? undefined : 'name'}
          kindInHead
        />
      ) : description && draft && shortItem ? (
        <ItemShortForm
          place={place}
          config={config}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          mode='create'
          idPrefix={`catalog-new-${place.key}`}
          autoFocus={touch ? undefined : 'name'}
          kindInHead
          photo={photo.box()}
        />
      ) : description && draft && shortRouting ? (
        <RoutingShortForm
          place={place}
          config={config}
          description={description}
          draft={draft}
          onChange={edit}
          problems={problems}
          mode='create'
          idPrefix={`catalog-new-${place.key}`}
          autoFocus={touch ? undefined : 'name'}
        />
      ) : description && draft ? (
        <CatalogFields
          place={place}
          config={shopShort ? shopShortConfig(config) : config}
          description={
            shopShort
              ? shopShortDescription(config.key, description)
              : description
          }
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
      {draft && Preview ? <Preview draft={draft} /> : null}
    </fieldset>
  );
  const guard = () => (dirtyRef.current && dirty) || Boolean(photo.file);

  // The route has a panel of its own already (a drawer or a dialog, `createAs`): a small box of a short project keeps
  // that panel out of sight and opens over the list alone.
  const underHidden = (box: ReactElement) => {
    const Panel = config.createAs === 'drawer' ? RouteDrawer : RouteDialog;
    return (
      <Panel
        title={t(`catalogs.${config.key}.new`)}
        bare
        className='pointer-events-none opacity-0'
      >
        {box}
      </Panel>
    );
  };

  if (shortEntry && isSmallCatalog(config.key))
    return underHidden(
      description ? (
        <SmallDialog
          config={config}
          tone={tone}
          description={description}
          onClose={() =>
            void navigate({ pathname: listPath, search }, { replace: true })
          }
        />
      ) : (
        <span hidden />
      ),
    );

  // A group of a short project has a box of its own (`group-dialog/`).
  if (shortEntry && isBoxCatalog(config.key))
    return underHidden(
      description ? (
        <GroupDialog
          config={config}
          tone={tone}
          description={description}
          initialParent={under ?? undefined}
          onClose={() =>
            void navigate({ pathname: listPath, search }, { replace: true })
          }
        />
      ) : (
        <span hidden />
      ),
    );

  const kindField = shortCustomer ? 'customerType' : 'supplierType';
  const partyKind =
    PartyForm && description
      ? formFields(description).find((field) => field.name === kindField)
      : undefined;

  if (shortItem || PartyForm)
    return (
      <ItemShortDialog
        config={config}
        tone={tone}
        description={description}
        draft={draft}
        onChange={edit}
        dirty={guard}
        busy={busy}
        changed={[...changed, ...changedLines]}
        errorCount={errorCount}
        onNextError={() => focusFirstInvalid(rootRef.current)}
        onUndo={() => reset(start)}
        keptNote={
          again.length
            ? t('catalogForm.create.keep', { fields: again.join(', ') })
            : ''
        }
        onSubmit={(more) => void submit(more)}
        {...(shortCustomer
          ? {
              foot: {
                note: t('sales.customerShort.keep'),
                changedText: t('sales.customerShort.changed', {
                  count: changed.length + changedLines.length,
                }),
              },
            }
          : {})}
        {...(PartyForm
          ? {
              className: 'sm:max-w-[min(62.5rem,calc(100vw-3rem))]',
              picker:
                partyKind && draft ? (
                  <PartyKindPicker
                    field={partyKind}
                    value={draft.values[kindField] ?? ''}
                    onChange={(next) =>
                      edit({
                        ...draft,
                        values: { ...draft.values, [kindField]: next },
                      })
                    }
                  />
                ) : null,
            }
          : {})}
      >
        {body}
      </ItemShortDialog>
    );

  // "Thêm trạm", "Thêm công đoạn" of a short project: a small box over the list (`sx-moi-tram-cong-doan`). The route
  // opens as a drawer (the long form), so its panel is kept out of sight and the box opens over it.
  if (shopShort) {
    const add = t(
      `manufacturingShort.shop.${config.key === 'workstation' ? 'addStation' : 'addOperation'}`,
    );
    return (
      <RouteDrawer title={add} bare className='pointer-events-none opacity-0'>
        <ShopDialog
          title={add}
          lead={<TileLead icon={config.icon} tone={tone} />}
          dirty={dirty || Boolean(photo.file)}
          busy={busy}
          disabled={!description}
          onClose={() =>
            void navigate({ pathname: listPath, search }, { replace: true })
          }
          onSubmit={(next) => void submit(next)}
        >
          {/* A station's hourly price is written "đ", as the mock writes money. */}
          <DocCurrencyProvider currency='đ'>{body}</DocCurrencyProvider>
        </ShopDialog>
      </RouteDrawer>
    );
  }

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
      className={shortRouting ? DRAWER_WIDTH.invoice : DRAWER_WIDTH.record}
    >
      <div
        className='flex min-h-full flex-col'
        data-slot='catalog-create-drawer'
      >
        <DrawerCreateHead
          icon={config.icon}
          tone={tone}
          // A new routing of a short project is headed like the other forms: its name alone, no note on required marks.
          eyebrow={shortRouting ? undefined : t(`catalogs.${config.key}.new`)}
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
                  : shortRouting
                    ? ''
                    : t('catalogForm.requiredNote')}
              </span>
            }
          />
        </div>
      </div>
    </RouteDrawer>
  );
}

/** The small box of a station or an operation: the head with its tile, then "Huỷ" and the two ways to add. */
function ShopDialog({
  title,
  lead,
  dirty,
  busy,
  disabled,
  onClose,
  onSubmit,
  children,
}: {
  readonly title: string;
  readonly lead: ReactNode;
  readonly dirty: boolean;
  readonly busy: boolean;
  readonly disabled: boolean;
  readonly onClose: () => void;
  readonly onSubmit: (again: boolean) => void;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <FormDialog
      open
      onClose={onClose}
      size='sm'
      dirty={dirty}
      busy={busy}
      header={
        <header className='flex shrink-0 items-center gap-3 border-b py-4 pr-14 pl-6 max-sm:pl-4'>
          {lead}
          <DialogTitle className='min-w-0 text-[19px]! font-bold'>
            {title}
          </DialogTitle>
        </header>
      }
      footer={
        <div className='flex shrink-0 items-center justify-end gap-3 border-t bg-popover px-6 py-4 max-sm:px-4 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
          <Button
            type='button'
            variant='ghost'
            className='h-10 pointer-coarse:h-11'
            onClick={onClose}
          >
            {t('settings.cancel')}
            <Kbd className='max-sm:hidden'>Esc</Kbd>
          </Button>
          <div className='flex'>
            <Button
              type='button'
              disabled={busy || disabled}
              className='h-10 rounded-r-none font-semibold pointer-coarse:h-11'
              onClick={() => onSubmit(false)}
            >
              {title}
              <Kbd className='bg-primary-foreground/20 text-primary-foreground max-sm:hidden'>
                Ctrl ↵
              </Kbd>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type='button'
                    disabled={busy || disabled}
                    aria-label={t('shortForms.item.saveAndNext')}
                    className='h-10 rounded-l-none border-l border-l-primary-foreground/30 px-2.5 pointer-coarse:size-11'
                  />
                }
              >
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' side='top' className='w-64'>
                <DropdownMenuItem
                  className='pointer-coarse:min-h-11'
                  onClick={() => onSubmit(true)}
                >
                  {t('shortForms.item.saveAndNext')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      }
    >
      {children}
    </FormDialog>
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
  readonly eyebrow?: string;
  readonly title: string;
}): ReactElement {
  const controls = useDrawerHeadControls();
  return (
    <header className='sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-4 py-3 sm:px-6'>
      {controls?.start}
      <HeadTile icon={icon} tone={tone} size={40} />
      <div className='min-w-0 flex-1'>
        {eyebrow ? (
          <p className='text-xs text-muted-foreground'>{eyebrow}</p>
        ) : null}
        <h2 className='font-heading text-20 font-semibold break-words'>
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
  const description = useVisibleDescription(config.key, described.data?.data);
  return <CreateForm place={place} config={config} description={description} />;
}

/** The add form of one catalog under one module: a dialog, or a drawer for the long ones. */
export function CatalogCreatePage({
  place,
}: {
  readonly place: CatalogPlace;
}): ReactElement {
  const config = useCatalogConfig(place.key);
  const listPath =
    useCatalogLinks(place.module).listPath(config.key) ??
    `/${place.module}${place.path}`;
  // A project of short forms types prices in one table; there is no price list to add.
  if (useFeatureOff('fullEntry') && place.key === 'priceList')
    return <Navigate to={listPath} replace />;
  return <CatalogCreate place={place} config={config} />;
}
