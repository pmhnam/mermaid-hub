import classDiagram from './classDiagram';
import erDiagram from './erDiagram';
import flowchart from './flowchart';
import sequence from './sequence';
import stateDiagram from './stateDiagram';
import type { DiagramAdapter } from './types';

/**
 * Adapter for the diagram type Mermaid detected (`flowchart-v2`, `sequence`,
 * `classDiagram`, `stateDiagram`, `er`, ...). Other diagram types can still be
 * viewed and edited as code; they just have no on-canvas editing tools.
 */
export const adapterFor = (diagramType: string | undefined): DiagramAdapter | undefined => {
  const type = diagramType?.toLowerCase() ?? '';
  if (type.startsWith('flowchart') || type === 'graph') return flowchart;
  if (type.startsWith('sequence')) return sequence;
  if (type.startsWith('class')) return classDiagram;
  if (type.startsWith('state')) return stateDiagram;
  if (type === 'er' || type.startsWith('erdiagram')) return erDiagram;
  return undefined;
};
