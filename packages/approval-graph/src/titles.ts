/**
 * The name of a step whose "Tên bước" is left empty: who approves it, and "duyệt". The server writes it into the saved
 * diagram (`autoTitle`), so the diagram, a document's approval tab, the inbox and the history all say the same words;
 * the editor works it out the same way, and again when the approver changes. Vietnamese: it is stored data.
 */
import type { ApproverSource, FlowGraph, StepNode } from './types.ts';

export interface StepNames {
  readonly role: (key: string) => string | undefined;
  readonly user: (id: string) => string | undefined;
  readonly unit: (id: string) => string | undefined;
}

const above = (level: number): string =>
  level > 1 ? ` trên ${level - 1} cấp` : '';

function approverName(source: ApproverSource, names: StepNames): string {
  switch (source.kind) {
    case 'role':
      return (source.role && names.role(source.role)) || 'Người giữ vai trò';
    case 'user':
      return (
        source.userIds
          .map((id) => names.user(id))
          .filter(Boolean)
          .join(', ') || 'Người được chọn'
      );
    case 'field':
      return 'Người ghi trên chứng từ';
    case 'head':
      return `Trưởng đơn vị${above(source.level)}`;
    case 'deputy':
      return `Phó đơn vị${above(source.level)}`;
    case 'headChain':
      return 'Chuỗi trưởng đơn vị';
    case 'unitHead':
      return `Trưởng ${names.unit(source.unitId) ?? 'đơn vị'}`;
    case 'unitDeputies':
      return `Phó ${names.unit(source.unitId) ?? 'đơn vị'}`;
  }
}

export function autoStepTitle(
  who: StepNode['who'],
  names: StepNames,
): string {
  const people = who.map((source) => approverName(source, names)).join(', ');
  return people ? `${people.slice(0, 194)} duyệt` : 'Bước duyệt';
}

/** A source somebody has finished choosing; a step with a half-chosen one has no name to give yet. */
const chosen = (source: ApproverSource): boolean =>
  source.kind === 'user'
    ? source.userIds.length > 0
    : source.kind === 'role'
      ? source.role !== ''
      : true;

/** The diagram with every unnamed step named after its approver; a name a person typed stays as it is. */
export function nameSteps(graph: FlowGraph, names: StepNames): FlowGraph {
  return {
    ...graph,
    nodes: graph.nodes.map((node) =>
      node.kind === 'step' &&
      (!node.title || node.autoTitle) &&
      node.who.length &&
      node.who.every(chosen)
        ? {
            ...node,
            title: autoStepTitle(node.who, names),
            autoTitle: true,
          }
        : node,
    ),
  };
}
