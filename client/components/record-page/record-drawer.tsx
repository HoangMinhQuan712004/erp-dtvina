import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { useLocation } from 'react-router';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import { RouteDrawer } from '#components/route-drawer';
import { useShortLineWidth } from '#components/short-line-drawer';

import { withoutRecordTab } from './model.js';
import { RecordPage, type RecordPageProps } from './record-page.js';

/** A document or catalog type's drawers share one width and one full-size choice per person (drawer.md item 7). */
const recordDrawerKey = (type: string): string => `documents.${type}`;

/**
 * A record of a document or catalog type opened from its list: the record's whole page (record-page.md) in the
 * right-hand drawer over the list (docs/design/drawer.md, "Chứng từ và danh mục: ngăn là trang của bản ghi").
 * Declare it as the list route's child with `presentation: { kind: 'drawer' }`, at the address `recordHref` gives, so a
 * link, a reload or a notice opens the list with this record's drawer. The page lays itself out by the drawer's width;
 * the expand button first and × last in the page's own head widen the drawer up to the sidebar and close it (no bar of
 * their own, owner 2026-11-24); the width and the expanded choice are kept per person and type. Unsaved changes ask
 * before every way of closing, through the page's own question. No edge and no expand button on a phone, where the
 * drawer is already the whole screen.
 */
export function DocumentRecordDrawer({
  width = DRAWER_WIDTH.record,
  ...props
}: RecordPageProps & {
  /** A narrower drawer for a record with little to show (`DRAWER_WIDTH.catalogSimple`). */
  readonly width?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { search } = useLocation();
  const shownWidth = useShortLineWidth(props.type, width);
  // Every way of leaving goes back to the list's query without the record's open tab: ×, Esc, the backdrop, the
  // breadcrumb and Xoá.
  const [listPath = '', listQuery] = props.list?.to.split('?') ?? [];
  const list = props.list && {
    ...props.list,
    to: `${listPath}${withoutRecordTab(listQuery ? `?${listQuery}` : '')}`,
  };
  return (
    <RouteDrawer
      title={props.list?.label ?? t('recordPage.drawerTitle')}
      bare
      expandable
      resizeKey={recordDrawerKey(props.type)}
      className={shownWidth}
      closeTo={{ pathname: '..', search: withoutRecordTab(search), hash: '' }}
    >
      <RecordPage {...props} list={list} presentation='drawer' />
    </RouteDrawer>
  );
}
