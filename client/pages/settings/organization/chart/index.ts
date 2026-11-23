/**
 * The whole-tree chart of System settings › Tổ chức (organization-ui.md, mục 5 "Sơ đồ toàn cây"; owned by session
 * T-C2). The page shell (T-C1) imports only from here: it puts `OrgChart` in place of the detail pane when the URL says
 * `v=chart`.
 */
export { OrgChart, type OrgChartProps } from './org-chart.js';
export {
  CHART_BOX,
  chainAbove,
  chartLayout,
  openToLevel,
  type ChartBox,
  type ChartLayout,
} from './layout.js';
