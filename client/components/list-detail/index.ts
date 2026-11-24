/**
 * The list-and-detail pattern of the settings modules (docs/design/roles-page-ui.md, mục 4): one set of components
 * shared by Vai trò, Người dùng and Tổ chức rather than a convention rewritten per page.
 */
export { DetailDrawer } from './detail-drawer.js';
export { DetailHeader, DetailTabs } from './detail-header.js';
export {
  FoldingFilterBar,
  type FoldingFilter,
  type FoldingFilterExtra,
} from './filter-bar.js';
export {
  PHONE_QUERY,
  TWO_PANES_QUERY,
  useListDetail,
  useListDetailWidth,
  useMediaQuery,
  type ListDetailState,
  type ListDetailWidth,
} from './layout.js';
export { DetailPane, ListDetail, type ResizableList } from './list-detail.js';
export {
  ListNoMatch,
  ListPane,
  ListRow,
  PaneSearchBox,
  type PaneSearch,
} from './list-pane.js';
export {
  DetailSkeleton,
  EmptyLine,
  InfoTip,
  ListSkeleton,
  SaveBar,
  SegmentedFilter,
  TabBody,
  TabToolbar,
  type SegmentOption,
} from './tab-parts.js';
