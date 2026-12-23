import type { DocumentationConfig, EditorMode } from '$/types';
import { env } from '$/util/env';
import { standardizeDiagramType } from '$/util/mermaid';

const docURLBase = env.docsUrl;
const docMap = {
  architecture: {
    code: '/syntax/architecture.html'
  },
  block: {
    code: '/syntax/block.html'
  },
  c4: {
    code: '/syntax/c4.html'
  },
  class: {
    code: '/syntax/classDiagram.html',
    config: '/syntax/classDiagram.html#configuration'
  },
  er: {
    code: '/syntax/entityRelationshipDiagram.html',
    config: '/syntax/entityRelationshipDiagram.html#styling'
  },
  flowchart: {
    code: '/syntax/flowchart.html',
    config: '/syntax/flowchart.html#configuration'
  },
  gantt: {
    code: '/syntax/gantt.html',
    config: '/syntax/gantt.html#configuration'
  },
  gitGraph: {
    code: '/syntax/gitgraph.html',
    config: '/syntax/gitgraph.html#gitgraph-specific-configuration-options'
  },
  journey: {
    code: '/syntax/userJourney.html'
  },
  kanban: {
    code: '/syntax/kanban.html',
    config: '/syntax/kanban.html#configuration-options'
  },
  mindmap: {
    code: '/syntax/mindmap.html'
  },
  packet: {
    code: '/syntax/packet.html',
    config: '/config/schema-docs/config-defs-packet-diagram-config.html'
  },
  pie: {
    code: '/syntax/pie.html',
    config: '/syntax/pie.html#configuration'
  },
  quadrantChart: {
    code: '/syntax/quadrantChart.html',
    config: '/syntax/quadrantChart.html#chart-configurations'
  },
  requirement: {
    code: '/syntax/requirementDiagram.html'
  },
  sankey: {
    code: '/syntax/sankey.html',
    config: '/syntax/sankey.html#configuration'
  },
  sequence: {
    code: '/syntax/sequenceDiagram.html',
    config: '/syntax/sequenceDiagram.html#configuration'
  },
  stateDiagram: {
    code: '/syntax/stateDiagram.html'
  },
  timeline: {
    code: '/syntax/timeline.html',
    config: '/syntax/timeline.html#themes'
  },
  treemap: {
    code: '/syntax/treemap.html',
    config: '/syntax/treemap.html#configuration-options'
  },
  xychart: {
    code: '/syntax/xyChart.html',
    config: '/syntax/xyChart.html#chart-configurations'
  },
  zenuml: {
    code: '/syntax/zenuml.html'
  }
} as const satisfies DocumentationConfig;

/** Page of the Mermaid documentation about a diagram type, or its start page. */
export const diagramDocs = (
  diagramType: string | undefined,
  editorMode: EditorMode = 'code'
): { key: string; url: string } => {
  if (!diagramType) return { key: '', url: docURLBase };
  const key = standardizeDiagramType(diagramType);
  const docConfig: { code: string; config?: string } = docMap[key as keyof typeof docMap] ?? {
    code: ''
  };
  return { key, url: docURLBase + (docConfig[editorMode] ?? docConfig.code ?? '') };
};
