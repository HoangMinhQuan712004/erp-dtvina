import { useTranslation } from '@nocobase/i18n/client';
import { BanknoteIcon, FileTextIcon, UserRoundIcon } from 'lucide-react';
import { useMemo, type ComponentType } from 'react';

import {
  documentTypeTone,
  type PalettePage,
} from '#components/command-palette-model';
import type { Tone } from '#components/tone';
import type { RecentItems } from '#hooks/use-recent-items';

import { railTarget } from '../../layouts/module-navigation.js';
import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { buildRouteNavigation } from '../../routing/route-navigation.js';
import { CATALOG_CONFIGS } from '../catalogs/config.js';
import { useHomeLinks } from './links.js';

/** Rows of "Mở gần đây" unless the page asks for another number. */
export const SHOWN = 6;

const PEOPLE = new Set(['customer', 'supplier']);

export interface RecentRow {
  readonly key: string;
  readonly to: string;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly tone: Tone;
  readonly name: string;
  readonly note: string;
}

/**
 * The records and pages opened recently as one list, records first (the same memory Ctrl+K offers before typing). Pages
 * the menu already has one press away are left out: this page, the inbox, search and each module's own overview.
 */
export function useRecentRows(
  pages: readonly PalettePage[],
  recent: RecentItems,
  limit: number = SHOWN,
): readonly RecentRow[] {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useHomeLinks();
  const inMenu = useMemo(
    () =>
      new Set([
        '/',
        '/inbox',
        '/search',
        ...buildRouteNavigation(routes, denied)
          .filter((item) => item.subsystem)
          .flatMap((item) => railTarget(item)?.path ?? []),
      ]),
    [routes, denied],
  );
  const documents = recent.documents.flatMap((document): RecentRow[] => {
    const path =
      links.recordPath(document.type, document.id) ??
      links.listPath(document.type, document.number ?? document.label ?? '');
    if (path === undefined) return [];
    // A catalog record is known by its name, a document by its number.
    const catalog = document.type in CATALOG_CONFIGS;
    const name =
      (catalog
        ? (document.label ?? document.number)
        : (document.number ?? document.label)) ?? t(document.typeTitle);
    return [
      {
        key: `${document.type}:${document.id}`,
        to: path,
        icon: PEOPLE.has(document.type)
          ? UserRoundIcon
          : document.type === 'paymentEntry'
            ? BanknoteIcon
            : FileTextIcon,
        tone: documentTypeTone(document.type, document.tone),
        name,
        note:
          !catalog && document.label && document.label !== name
            ? document.label
            : t(document.typeTitle),
      },
    ];
  });
  const byKey = new Map(pages.map((page) => [page.key, page]));
  const visited = recent.pages.flatMap((entry): RecentRow[] => {
    const page = byKey.get(entry.key);
    return page && !inMenu.has(page.path)
      ? [
          {
            key: page.key,
            to: page.path,
            icon: page.icon ?? FileTextIcon,
            tone: page.tone,
            name: page.title,
            note: page.context.join(' › '),
          },
        ]
      : [];
  });
  return [...documents, ...visited].slice(0, limit);
}
