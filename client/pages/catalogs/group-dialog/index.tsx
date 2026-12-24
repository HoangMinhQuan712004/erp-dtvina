/**
 * The box of a group in a project of short forms (mau-nhom, chủ dự án 2026-12-22), shared by the item, supplier and
 * customer groups and the asset locations (mau-vi-tri): three answers on the left, the groups there are on the right with the one being typed at its place.
 * It adds, edits, and is what a picker's "Thêm" opens; each writes through the ordinary record routes.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown, CircleAlert, Folder, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import type { CatalogOption } from '#components/catalog-picker';
import type { DocumentTypeDescription } from '#components/document-list';
import { useMediaQuery } from '#components/list-detail/layout';
import { FormDialog, TileLead, useOverlayClose } from '#components/overlay';
import { recordPath, type RecordActivity } from '#components/record-page/model';
import {
  RecordPageContext,
  type RecordPageContextValue,
} from '#components/record-page/context';
import { RecordLogTab } from '#components/record-page/record-activity';
import { useFeedFirstPage } from '#components/record-page/use-paged-feed';
import { Alert, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';
import { Kbd } from '#components/ui/kbd';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { cn } from '#lib/utils';

import { refusalData } from '#lib/refusal-metadata';
import type { CatalogConfig } from '../config.js';
import { useFormProblems } from '../errors.js';
import { changesOf, createBody, draftOf } from '../form-model.js';
import type { catalogModule } from '../modules.js';

import { branchOf, plainName, rowsOf, type GroupNode } from './model.js';
import { useGroups } from './use-groups.js';

const NEW = '__new';

export interface GroupDialogProps {
  readonly config: CatalogConfig;
  readonly tone: ReturnType<typeof catalogModule>['tone'];
  readonly description: DocumentTypeDescription;
  /** The record being edited; absent when a group is added. */
  readonly record?: Readonly<Record<string, unknown>> & {
    readonly id: string;
  };
  readonly initialName?: string;
  /** The branch "Thêm con" was pressed on; the root group otherwise. */
  readonly initialParent?: string;
  /** A picker takes the new group at once, so there is no "and the next one". */
  readonly once?: boolean;
  readonly onClose: () => void;
  /** A group was saved. `again`: the box stays for the next one. */
  readonly onSaved?: (option: CatalogOption, again: boolean) => void;
}

export function GroupDialog({
  config,
  tone,
  description,
  record,
  initialName,
  initialParent,
  once,
  onClose,
  onSaved,
}: GroupDialogProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const problemsText = useFormProblems(description);
  const type = config.key;
  // A location is a place, not a group: the box says so.
  const place = type === 'location';
  const warehouse = type === 'warehouse';
  const block = place ? 'location.' : warehouse ? 'warehouse.' : '';
  const word = (key: string): string => t(`groupForm.${block}${key}`);
  const Node = place || warehouse ? config.icon : Folder;
  const parentField = config.tree?.parent ?? '';
  // Drawn once: what is typed here was typed over this version, however often the record is read again.
  // eslint-disable-next-line react/hook-use-state -- never set again
  const [base] = useState(() => draftOf(description, record));
  const [revision, setRevision] = useState(0);
  const groups = useGroups(type, revision);
  const [name, setName] = useState(initialName ?? base.values.name ?? '');
  const [picked, setPicked] = useState<string | undefined>(
    record ? (base.values[parentField] ?? '') : initialParent,
  );
  const [isGroup, setIsGroup] = useState(base.values.isGroup === 'true');
  const [address, setAddress] = useState(base.values.addressLine1 ?? '');
  const [problem, setProblem] = useState<string>();
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  // An existing group has a change log too (components.md, "Nhật ký").
  const [tab, setTab] = useState<'form' | 'log'>('form');
  const nameRef = useRef<HTMLInputElement>(null);
  const touch = useMediaQuery('(pointer: coarse)');

  const nodes = useMemo(() => groups.nodes ?? [], [groups.nodes]);
  const root = nodes.find((node) => !node.parentId && node.isGroup)?.id ?? '';
  // The root group itself has no parent; everything else starts under it.
  const startParent = record
    ? (base.values[parentField] ?? '')
    : (initialParent ?? root);
  const parent = picked ?? root;
  const changed = [
    name.trim() !== (base.values.name ?? '').trim(),
    parent !== startParent,
    isGroup !== (base.values.isGroup === 'true'),
    address.trim() !== (base.values.addressLine1 ?? '').trim(),
  ].filter(Boolean).length;

  const own = useMemo(
    () => (record ? branchOf(nodes, record.id) : new Set<string>()),
    [nodes, record],
  );
  const taken = useMemo(() => {
    const wanted = plainName(name);
    return (
      wanted !== '' &&
      nodes.some(
        (node) => node.id !== record?.id && plainName(node.name) === wanted,
      )
    );
  }, [nodes, name, record]);

  const current = record?.id ?? NEW;
  const shown = useMemo(() => {
    const typed: GroupNode = {
      id: current,
      name: name.trim(),
      parentId: parent || null,
      isGroup,
    };
    const others = nodes.filter((node) => node.id !== current);
    return rowsOf(typed.name ? [...others, typed] : others);
  }, [nodes, current, name, parent, isGroup]);
  const choices = useMemo(
    () => rowsOf(nodes.filter((node) => node.isGroup && !own.has(node.id))),
    [nodes, own],
  );
  // The typed row is kept in sight as it moves.
  const mark = useRef<HTMLLIElement>(null);
  useEffect(() => {
    mark.current?.scrollIntoView?.({ block: 'nearest' });
  }, [shown]);

  const title = record
    ? t(`groupForm.editTitle.${type}`)
    : t(`catalogs.${type}.new`);
  const primary = record ? t('groupForm.save') : t(`catalogs.${type}.new`);

  async function submit(again: boolean): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    if (!name.trim()) {
      setProblem(word('nameRequired'));
      nameRef.current?.focus();
      return;
    }
    const values = {
      ...base.values,
      name: name.trim(),
      [parentField]: parent,
      isGroup: String(isGroup),
      ...(warehouse ? { addressLine1: address.trim() } : {}),
    };
    const draft = { values, lines: base.lines };
    const body = record
      ? changesOf(description, base, draft)
      : createBody(description, {
          values: { ...config.defaults, ...values },
          lines: base.lines,
        });
    if (!body) {
      onClose();
      return;
    }
    const path = record
      ? recordPath(type, record.id)
      : `documents/${type}/records`;
    setBusy(true);
    try {
      const saved = await submission.run({ path, body }, (key, signal) =>
        api
          .request<{ data: { id: string; code: string } }>({
            path,
            method: record ? 'PATCH' : 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      setBusy(false);
      if (!saved) return;
      announceDataChange({ scopes: [`documents/${type}`] });
      toaster.show({
        type: 'success',
        title: record
          ? t('groupForm.saved', { name: name.trim() })
          : t('catalogs.picker.created', { name: name.trim() }),
      });
      onSaved?.(
        {
          id: record?.id ?? saved.id,
          code: saved.code,
          name: name.trim(),
          active: true,
        },
        again,
      );
      if (again) {
        setName('');
        setAddress('');
        setIsGroup(false);
        setPicked(parent);
        setRevision((value) => value + 1);
        setTimeout(() => nameRef.current?.focus());
      } else onClose();
    } catch (error) {
      settleSubmission(submission, error);
      const fields = problemsText.server(error, draft);
      const named = fields.name ?? fields[parentField];
      if (named) setProblem(String(named));
      else
        setFailure(
          isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t(
                `docs.errors.${(error as { reason?: string } | null)?.reason}`,
                { ...refusalData(error), defaultValue: t('catalogs.common.createFailed') },
              ),
        );
      setBusy(false);
    }
  }

  // Ctrl Enter saves from anywhere in the box.
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event) => {
      if (
        event.key !== 'Enter' ||
        !(event.ctrlKey || event.metaKey) ||
        event.defaultPrevented
      )
        return;
      // A form under a picker's box has a Ctrl Enter of its own: this press is the box's alone.
      event.preventDefault();
      event.stopPropagation();
      if (tab === 'form') void submit(false);
    };
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', listen, true);
    return () => window.removeEventListener('keydown', listen, true);
  }, []);

  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      // Opened from a picker's form, which is drawn at 87.5% on a low window (styles.css, `laptop-zoom`).
      className={cn(
        'sm:max-w-[min(53.75rem,calc(100vw-3.75rem))]',
        once && 'laptop-zoom',
      )}
      bodyClassName='p-0!'
      dirty={changed > 0}
      busy={busy}
      header={
        <header className='flex shrink-0 items-center gap-3 border-b py-[16px] pr-14 pl-[24px] max-sm:pl-4'>
          <TileLead icon={config.icon} tone={tone} />
          <DialogTitle className='min-w-0 text-[19px]! font-bold'>
            {title}
          </DialogTitle>
          {record ? (
            <ToggleGroup
              aria-label={word('viewLabel')}
              spacing={0}
              variant='outline'
              value={[tab]}
              onValueChange={(next) => {
                if (next[0]) setTab(next[0] as 'form' | 'log');
              }}
              className='ml-auto shrink-0'
            >
              {(['form', 'log'] as const).map((value) => (
                <ToggleGroupItem
                  key={value}
                  value={value}
                  className='h-8 px-3 data-pressed:bg-primary/10 data-pressed:text-primary pointer-coarse:h-11'
                >
                  {word(`views.${value}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          ) : null}
        </header>
      }
      footer={
        tab === 'form' ? (
          <GroupFooter
            busy={busy || !groups.nodes}
            changed={changed}
            primary={primary}
            again={!once && !record}
            keepNote={word('keepNote')}
            onSubmit={(again) => void submit(again)}
          />
        ) : null
      }
    >
      {record && tab === 'log' ? (
        <div className='min-h-80 p-4'>
          <GroupLog
            description={description}
            id={record.id}
            nodes={nodes}
          />
        </div>
      ) : null}
      <div
        hidden={tab !== 'form'}
        data-slot='group-form'
        className='grid min-h-0 [&[hidden]]:hidden sm:grid-cols-[minmax(0,1fr)_21rem] lg:grid-cols-[minmax(0,1fr)_23.75rem]'
      >
        <fieldset
          disabled={busy}
          className='flex min-w-0 flex-col gap-[19px] px-[24px] py-[22px] max-sm:px-4'
        >
          {failure ? (
            <Alert variant='destructive'>
              <CircleAlert />
              <AlertTitle>{failure}</AlertTitle>
            </Alert>
          ) : null}
          <div>
            <label
              htmlFor='group-name'
              className='mb-[7px] block text-[13px] font-semibold'
            >
              {t('groupForm.name')} <b className='text-destructive'>*</b>
            </label>
            <Input
              id='group-name'
              ref={nameRef}
              value={name}
              autoFocus={!touch}
              autoComplete='off'
              aria-required
              aria-invalid={problem ? true : undefined}
              onChange={(event) => {
                setName(event.target.value);
                setProblem(undefined);
              }}
              onKeyDown={(event) => {
                if (
                  event.key !== 'Enter' ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.nativeEvent.isComposing
                )
                  return;
                event.preventDefault();
                event.stopPropagation();
                void submit(false);
              }}
              className='h-[48px] rounded-[9px] px-3 text-[17px]! font-semibold focus-visible:border-2 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15'
            />
            {problem ? (
              <p role='alert' className='mt-1.5 text-[13px] text-destructive'>
                {problem}
              </p>
            ) : taken ? (
              <p
                role='status'
                className='mt-1.5 flex items-center gap-1.5 text-[13px] text-tone-amber-foreground'
              >
                <TriangleAlert className='size-4 shrink-0' />
                {word('duplicate')}
              </p>
            ) : null}
          </div>
          <div>
            <span className='mb-[7px] block text-[13px] font-semibold'>
              {word('parent')}
            </span>
            <ChoiceCombobox
              label={word('parent')}
              value={parent}
              options={choices.map((row) => ({
                value: row.node.id,
                label: row.node.name,
                depth: row.depth,
              }))}
              onChange={setPicked}
              // The root group stays where it is.
              disabled={record !== undefined && !startParent}
              className='w-full rounded-[9px] data-[size=default]:h-[38px] pointer-coarse:data-[size=default]:h-11'
            />
          </div>
          {warehouse ? (
            <label className='block'>
              <span className='mb-[7px] block text-[13px] font-semibold'>
                {word('address')}
              </span>
              <Input
                value={address}
                maxLength={140}
                autoComplete='off'
                className='h-[38px] rounded-[9px] pointer-coarse:h-11'
                onChange={(event) => setAddress(event.target.value)}
              />
            </label>
          ) : null}
          <label className='flex cursor-pointer items-center gap-3 pointer-coarse:min-h-11'>
            <Switch
              checked={isGroup}
              onCheckedChange={setIsGroup}
              className='data-[size=default]:h-[22px]! data-[size=default]:w-[38px]! [&_[data-slot=switch-thumb]]:ml-[2px] [&_[data-slot=switch-thumb]]:size-[18px]!'
            />
            <span>
              <span className='block font-semibold'>{word('isGroup')}</span>
              <span className='mt-0.5 block text-[13px] font-semibold text-muted-foreground'>
                {word('isGroupHint')}
              </span>
            </span>
          </label>
        </fieldset>
        <div className='flex min-w-0 flex-col border-l bg-muted/40 p-[18px] max-sm:border-t max-sm:border-l-0 max-sm:p-4'>
          <section
            aria-label={word('existing')}
            className='flex flex-col gap-[13px] rounded-[14px] border border-border bg-card p-4'
          >
            <h2 className='flex items-center gap-[9px] text-sm font-bold'>
              <Node className='size-[18px] shrink-0 text-tone-teal-foreground' />
              {word('existing')}
            </h2>
            {!groups.nodes ? (
              groups.failed ? (
                <p className='text-[13px] text-muted-foreground'>
                  {word('loadFailed')}
                </p>
              ) : (
                <Skeleton className='h-40 w-full' />
              )
            ) : (
              <ul className='flex max-h-[320px] flex-col gap-0.5 overflow-y-auto text-[14.5px] max-sm:max-h-56'>
                {shown.map(({ node, depth }) => {
                  const here = node.id === current;
                  return (
                    <li
                      key={node.id}
                      ref={here ? mark : undefined}
                      data-group={here ? 'typed' : ''}
                      className={cn(
                        'flex h-[36px] shrink-0 items-center gap-[9px] rounded-lg pr-2.5',
                        depth === 0 && 'font-semibold',
                        here && 'bg-primary/10 font-semibold text-primary',
                      )}
                      style={{
                        paddingLeft: depth === 0 ? 10 : 38 + (depth - 1) * 20,
                      }}
                    >
                      {depth === 0 ? (
                        <Node
                          className={cn(
                            'size-[17px] shrink-0',
                            here ? 'text-primary' : 'text-muted-foreground',
                          )}
                        />
                      ) : null}
                      <span className='min-w-0 truncate' title={node.name}>
                        {node.name}
                      </span>
                      {here && !record ? (
                        <small className='ml-auto shrink-0 text-[12.5px] font-medium'>
                          {word('newTag')}
                        </small>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </FormDialog>
  );
}

/** The change log outside a record page: the rows read the field and group names from this context. */
function GroupLog({
  description,
  id,
  nodes,
}: {
  readonly description: DocumentTypeDescription;
  readonly id: string;
  readonly nodes: readonly GroupNode[];
}): ReactElement {
  const { t } = useTranslation();
  const type = description.key;
  const first = useFeedFirstPage<RecordActivity>(
    `${recordPath(type, id)}/activity`,
  );
  const page = {
    bundle: {
      type: { key: type, title: description.title },
      refs: {
        catalogs: {
          [type]: Object.fromEntries(
            nodes.map((node) => [node.id, { name: node.name }]),
          ),
        },
      },
    },
    fieldLabel: (field: string) => {
      const found = description.fields.find((item) => item.name === field);
      return found ? t(found.title) : field;
    },
    linkTo: () => '',
  } as unknown as RecordPageContextValue;
  return (
    <RecordPageContext.Provider value={page}>
      <RecordLogTab type={type} recordId={id} first={first} open />
    </RecordPageContext.Provider>
  );
}

function GroupFooter({
  busy,
  changed,
  primary,
  again,
  keepNote,
  onSubmit,
}: {
  readonly busy: boolean;
  readonly changed: number;
  readonly primary: string;
  readonly again: boolean;
  readonly keepNote: string;
  readonly onSubmit: (again: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { requestClose } = useOverlayClose();
  return (
    <div className='flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t bg-popover px-[24px] py-[16px] max-sm:px-4 max-sm:py-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
      <span aria-live='polite' className='text-[13px] text-muted-foreground'>
        {changed ? t('groupForm.changed', { count: changed }) : null}
      </span>
      <div className='ml-auto flex items-center gap-3 max-sm:w-full max-sm:justify-end'>
        <Button
          type='button'
          variant='ghost'
          className='h-[40px] gap-[9px] rounded-[10px] px-[17px] font-semibold pointer-coarse:h-[44px]'
          onClick={requestClose}
        >
          {t('settings.cancel')}
          <Kbd className='max-sm:hidden'>Esc</Kbd>
        </Button>
        <div className='flex'>
          <Button
            type='button'
            disabled={busy}
            className={cn(
              'h-[40px] gap-[9px] rounded-[10px] px-[17px] font-semibold pointer-coarse:h-[44px]',
              again && 'rounded-r-none border-r-0',
            )}
            onClick={() => onSubmit(false)}
          >
            {primary}
            <Kbd className='bg-primary-foreground/20 text-primary-foreground max-sm:hidden'>
              Ctrl ↵
            </Kbd>
          </Button>
          {again ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type='button'
                    disabled={busy}
                    aria-label={t('shortForms.item.saveAndNext')}
                    className='h-[40px] rounded-[10px] rounded-l-none border-y-0 border-r-0 border-l border-l-primary-foreground/30 px-2.5 pointer-coarse:size-11'
                  />
                }
              >
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' side='top' className='w-80'>
                <DropdownMenuItem
                  className='grid gap-0.5 pointer-coarse:min-h-11'
                  onClick={() => onSubmit(true)}
                >
                  <span className='font-semibold'>
                    {t('shortForms.item.saveAndNext')}
                  </span>
                  <span className='text-[13px] text-muted-foreground'>
                    {keepNote}
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
    </div>
  );
}
