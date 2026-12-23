const NAMES: [prefix: string, name: string][] = [
  ['architecture', 'Architecture'],
  ['block', 'Block'],
  ['c4', 'C4'],
  ['class', 'Class'],
  ['er', 'Entity relationship'],
  ['flowchart', 'Flowchart'],
  ['gantt', 'Gantt'],
  ['gitgraph', 'Git'],
  ['graph', 'Flowchart'],
  ['journey', 'User journey'],
  ['kanban', 'Kanban'],
  ['mindmap', 'Mindmap'],
  ['packet', 'Packet'],
  ['pie', 'Pie'],
  ['quadrant', 'Quadrant'],
  ['radar', 'Radar'],
  ['requirement', 'Requirement'],
  ['sankey', 'Sankey'],
  ['sequence', 'Sequence'],
  ['state', 'State'],
  ['timeline', 'Timeline'],
  ['treemap', 'Treemap'],
  ['xychart', 'XY chart'],
  ['zenuml', 'ZenUML']
];

/** Name people use for a diagram type Mermaid detected, such as `flowchart-v2`. */
export const diagramTypeName = (type: string | undefined): string | undefined => {
  const lower = type?.toLowerCase() ?? '';
  if (!lower) return undefined;
  return NAMES.find(([prefix]) => lower.startsWith(prefix))?.[1] ?? type;
};

/** The same from the source of a diagram, without parsing it. */
export const diagramTypeNameOf = (code: string): string | undefined => {
  const body = code.replace(/^\s*---[\S\s]*?\n---[^\S\n]*(?:\n|$)/, '');
  const line = body.split('\n').find((candidate) => /^\s*(?!%%)\S/.test(candidate));
  return diagramTypeName(/^\s*([\w-]+)/.exec(line ?? '')?.[1]);
};
