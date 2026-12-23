import { diagramData } from '@mermaid-js/examples';
import elkLayouts from '@mermaid-js/layout-elk';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';
import zenuml from '@mermaid-js/mermaid-zenuml';
import type { MermaidConfig, ParseResult, RenderResult } from 'mermaid';
import mermaid from 'mermaid';

mermaid.registerLayoutLoaders([...elkLayouts, ...tidyTreeLayouts]);
const init = mermaid.registerExternalDiagrams([zenuml]);

// Mermaid keeps one configuration for the whole page. Drawings take turns, so a thumbnail
// cannot change the theme of the diagram that is being drawn at the same time.
let lastRender: Promise<unknown> = Promise.resolve();

// An edit on the canvas is checked first and then shown, and moving things only changes
// positions: the same code comes by several times, and reading a large diagram is slow.
let lastParse: { code: string; result: ParseResult } | undefined;
let lastConfig = '';

export const render = (config: MermaidConfig, code: string, id: string): Promise<RenderResult> => {
  const result = lastRender.then(async () => {
    await init;
    // What the code may contain also depends on the configuration.
    const nextConfig = JSON.stringify(config);
    if (nextConfig !== lastConfig) lastParse = undefined;
    lastConfig = nextConfig;
    // Should be able to call this multiple times without any issues.
    mermaid.initialize(config);
    return await mermaid.render(id, code);
  });
  lastRender = result.catch(() => undefined);
  return result;
};

export const parse = async (code: string) => {
  if (lastParse?.code === code) return lastParse.result;
  const result = await mermaid.parse(code);
  lastParse = { code, result };
  return result;
};

/**
 * @see https://mermaid.js.org/config/schema-docs/config.html
 */
export const defaultMermaidConfig = mermaid.mermaidAPI.defaultConfig ?? {};

export const standardizeDiagramType = (diagramType: string) => {
  switch (diagramType) {
    case 'class':
    case 'classDiagram': {
      return 'classDiagram';
    }
    case 'graph':
    case 'flowchart':
    case 'flowchart-elk':
    case 'flowchart-v2': {
      return 'flowchart';
    }
    default: {
      return diagramType;
    }
  }
};

type DiagramDefinition = (typeof diagramData)[number];

export type SampleExample = DiagramDefinition['examples'][number];

const isValidDiagram = (diagram: DiagramDefinition): diagram is Required<DiagramDefinition> => {
  return Boolean(diagram.name && diagram.examples && diagram.examples.length > 0);
};

export const getSampleDiagrams = (): Record<string, SampleExample[]> => {
  const samples: Record<string, SampleExample[]> = {};
  for (const diagram of diagramData.filter((d) => isValidDiagram(d))) {
    // The default example comes first, so it is loaded when clicking the
    // diagram name and shown at the top of the example dropdown.
    samples[diagram.name.replace(/ (Diagram|Chart|Graph)/, '')] = [...diagram.examples].sort(
      (a, b) => Number(b.isDefault ?? false) - Number(a.isDefault ?? false)
    );
  }
  return samples;
};
