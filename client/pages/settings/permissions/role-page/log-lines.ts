/** A trail row as "Đổi gì" and "Thành" lines, for the short edition's Nhật ký of one role (mock `mo-vt-9b-nhat-ky`). */
import { useTranslation } from '@nocobase/i18n/client';

import { useFeatureOff } from '#lib/features';

import { memberChangeOf, type LogRow } from '../trail-groups.js';
import { useWord } from './look.js';
import { COLUMNS, ownsType } from './model.js';

export interface LogLine {
  readonly what: string;
  readonly to: string;
  /** The subsystem of a document type's line: equal changes of one subsystem are drawn as one. */
  readonly group?: string;
}

interface Access {
  readonly actions: readonly string[];
  readonly scope: string | null;
}

interface LevelState {
  readonly level: string;
  readonly scope: string | null;
}

export function useLogLines({
  typeTitle,
  adminLabel,
  roleName,
  scopeRole,
}: {
  readonly typeTitle: ((type: string) => string) | undefined;
  readonly adminLabel:
    | ((
        resource: { type: string; id: string },
        action?: string,
      ) => string | undefined)
    | undefined;
  readonly roleName: (key: string) => string;
  readonly scopeRole: string | undefined;
}): (row: LogRow) => LogLine[] {
  const { t } = useTranslation();
  const word = useWord();
  const short = useFeatureOff('fullEntry');
  const became = (from: string, to: string) =>
    word('history.became', { from, to });
  const scopeWord = (scope: string) =>
    word(`scope.${scope.replace('erp.', '')}`);
  const action = (name: string) =>
    String(t(`docs.actions.${name}`, { defaultValue: name }));
  const title = (type: string) => typeTitle?.(type) ?? type;
  const person = (who: string, added: boolean): LogLine => ({
    what: word('history.people'),
    to: word(added ? 'history.addPerson' : 'history.removePerson', { who }),
  });

  /** Actions added and taken, and whose records, of one type or administration row. */
  const difference = (
    from: readonly string[],
    to: readonly string[],
    name: (action: string) => string,
  ): string[] => {
    const added = to.filter((item) => !from.includes(item)).map(name);
    const removed = from.filter((item) => !to.includes(item)).map(name);
    return [
      added.length ? word('history.add', { what: added.join(', ') }) : '',
      removed.length
        ? word('history.remove', { what: removed.join(', ') })
        : '',
    ].filter(Boolean);
  };

  const roleUpdate = (details: Record<string, unknown>): LogLine[] => {
    const lines: LogLine[] = [];
    const named = details.title as { from?: string; to?: string } | undefined;
    if (named)
      lines.push({
        what: word('history.name'),
        to: became(named.from ?? '', named.to ?? ''),
      });
    if (details.description)
      lines.push({
        what: word('history.description'),
        to: word('history.changed'),
      });

    const levels = details.levels as
      { column: string; from: LevelState; to: LevelState }[] | undefined;
    for (const { column, from, to } of levels ?? []) {
      if (from.level !== to.level)
        lines.push({
          what: word(`column.${column}`),
          to: became(word(`level.${from.level}`), word(`level.${to.level}`)),
        });
      if (from.scope && to.scope && from.scope !== to.scope)
        lines.push({
          what: word('history.scopeOf', { column: word(`column.${column}`) }),
          to: became(scopeWord(from.scope), scopeWord(to.scope)),
        });
    }
    for (const price of (details.prices as
      { side: string; to: boolean }[] | undefined) ?? []) {
      const seen = (on: boolean) =>
        word(on ? 'history.seeing' : 'history.notSeeing');
      lines.push({
        what: word(`price.${price.side}`),
        to: became(seen(!price.to), seen(price.to)),
      });
    }

    // A save of the level screen already said its levels and prices: only the types set by themselves are left.
    const own = details.ownTypes as string[] | undefined;
    for (const change of (details.documents as
      { type: string; before: Access; after: Access }[] | undefined) ?? []) {
      if (levels && !own?.includes(change.type)) continue;
      const parts = difference(
        change.before.actions,
        change.after.actions,
        action,
      );
      const { scope: from } = change.before;
      const { scope: to } = change.after;
      if (from && to && from !== to)
        parts.push(became(scopeWord(from), scopeWord(to)));
      const column = COLUMNS.find((entry) => ownsType(entry, change.type));
      lines.push({
        what: title(change.type),
        to: parts.join('; ') || word('history.changed'),
        ...(column ? { group: word(`column.${column}`) } : {}),
      });
    }
    if (!levels || details.ownRows)
      for (const change of (details.admin as
        | {
            resource: { type: string; id: string };
            before: string[];
            after: string[];
          }[]
        | undefined) ?? [])
        lines.push({
          what: adminLabel?.(change.resource) ?? change.resource.id,
          to: difference(
            change.before,
            change.after,
            (name) => adminLabel?.(change.resource, name) ?? name,
          ).join('; '),
        });

    for (const receiver of (details.receivers as
      { type: string; from: string | null; to: string | null }[] | undefined) ??
      []) {
      const mode = (value: string | null) =>
        word(`incoming.${value ?? 'none'}`);
      lines.push({
        what: word('history.incoming', { type: title(receiver.type) }),
        to: became(mode(receiver.from), mode(receiver.to)),
      });
    }
    return lines;
  };

  return (row) => {
    const details = row.changes?.details ?? {};
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    switch (row.action) {
      case 'permission.roleCreate':
        return [
          {
            what: word('history.role'),
            to: details.copyFrom
              ? word('history.fromTemplate', {
                  role: roleName(text(details.copyFrom)),
                })
              : word('history.created'),
          },
        ];
      case 'permission.roleUpdate':
        return roleUpdate(details);
      case 'permission.roleDelete':
        return [{ what: word('history.role'), to: word('history.deleted') }];
      case 'permission.assign':
      case 'permission.unassign': {
        const subject = details.subject as
          { type?: string; id?: string } | undefined;
        const who =
          subject?.type === 'user'
            ? (row.objectLabel ?? '')
            : subject?.type === 'org.unit'
              ? short
                ? text(details.unitTitle) || (subject.id ?? '')
                : String(
                    t('permissionAdmin.trail.subject.unit', {
                      unit: text(details.unitTitle) || (subject.id ?? ''),
                    }),
                  )
              : subject?.type === 'org.head'
                ? String(t('permissionAdmin.trail.subject.head'))
                : subject?.type === 'org.deputy'
                  ? String(t('permissionAdmin.trail.subject.deputy'))
                  : (subject?.id ?? '');
        return [person(who, row.action === 'permission.assign')];
      }
      case 'permission.userRoles': {
        const change = memberChangeOf(row, scopeRole);
        return change
          ? [person(change.person, change.direction !== 'remove')]
          : [];
      }
      default:
        return [];
    }
  };
}
