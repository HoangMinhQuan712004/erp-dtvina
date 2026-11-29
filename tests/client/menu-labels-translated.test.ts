import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
} from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { createApplicationRoutes } from '../../client/routes.js';
import {
  pagePermissionResources,
  pagePermissionTitle,
} from '../../client/pages/settings/page-permissions.js';
import { pagePermissionTitles } from '../../client/pages/settings/page-permission-titles.js';

// U11-P1: a menu label or a page-permission name that has no translation shows its raw key to the person ("catalogs.dunningType.title").
// B13 and B15 added catalogs whose keys never reached the locale files. This reads every application route's navigation title,
// breadcrumb title and permission label and demands a real text in all three languages.

const flatten = (
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  routes.flatMap((route) => [route, ...flatten(route.children ?? [])]);

const localized = (resource: unknown, key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (value, part) =>
        value && typeof value === 'object'
          ? Reflect.get(value, part)
          : undefined,
      resource,
    );

const looksLikeKey = (text: string): boolean =>
  /^[A-Za-z][\w-]*(\.[\w-]+)+$/.test(text);

const application = resolveAppClientContributions([
  {
    packageName: 'menu-label-check-app',
    source: 'application',
    routes: createApplicationRoutes({
      notificationTemplates: { invitationConfigured: true },
    }),
  },
]);
const routes = flatten(application.routes).filter(
  (route) => route.source === 'application',
);

const languages = [
  ['vi-VN', viVN],
  ['en-US', enUS],
  ['zh-CN', zhCN],
] as const;

describe('menu labels and page-permission names', () => {
  it('translate every navigation and breadcrumb title in all three languages', () => {
    const missing: string[] = [];
    for (const route of routes) {
      const titles = [
        route.navigation?.title,
        route.breadcrumb?.title,
      ].filter((title): title is string => typeof title === 'string');
      for (const title of titles) {
        if (!looksLikeKey(title)) continue;
        for (const [name, resource] of languages) {
          const value = localized(resource, title);
          if (typeof value !== 'string' || value.trim() === '')
            missing.push(`${name} ${title} (${route.name})`);
        }
      }
    }
    expect(missing, 'Add the key to the locale files of all three languages.').toEqual(
      [],
    );
  });

  it('translates every page-permission name in all three languages', () => {
    const missing: string[] = [];
    for (const route of routes) {
      if (
        !route.componentLoader ||
        typeof route.authz !== 'object' ||
        route.authz.resource.type !== 'page'
      )
        continue;
      const title = pagePermissionTitle(route, pagePermissionTitles);
      if (!title || typeof title === 'string') continue;
      for (const [name, resource] of languages) {
        const value = localized(resource, title.key);
        if (typeof value !== 'string' || value.trim() === '')
          missing.push(`${name} ${title.key} (${route.name})`);
      }
    }
    expect(missing).toEqual([]);
    expect(pagePermissionResources).toBeDefined();
  });

  it('gives every catalog the words its list page and add form read', () => {
    const missing: string[] = [];
    for (const key of Object.keys(CATALOG_CONFIGS))
      for (const word of [
        'title',
        'description',
        'new',
        'newTitle',
        'emptyTitle',
        'emptyText',
      ])
        for (const [name, resource] of languages) {
          const value = localized(resource, `catalogs.${key}.${word}`);
          if (typeof value !== 'string' || value.trim() === '')
            missing.push(`${name} catalogs.${key}.${word}`);
        }
    expect(missing).toEqual([]);
  });
});
