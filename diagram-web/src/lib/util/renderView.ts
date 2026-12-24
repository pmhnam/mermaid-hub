import type { MermaidConfig } from 'mermaid';
import { render as renderDiagram } from './mermaid';
import { diagramForAppearance } from './diagramAppearance';

export interface PlacedDiagram {
  diagramType?: string;
  graphDiv?: SVGSVGElement;
}

/** Text is measured while drawing, so the font that this site brings along has to be there. */
const loadSiteFont = async (code: string, config: MermaidConfig): Promise<void> => {
  if (!`${code}${JSON.stringify(config)}`.includes('Recursive')) return;
  await document.fonts.load('16px "Recursive Variable"', code).catch(() => undefined);
};

/**
 * Renders the diagram and places the resulting SVG into the container,
 * applying the hand-drawn transform and sizing fixups. Shared by the
 * store-bound View and the standalone EmbedView.
 *
 * @returns The detected diagram type and the placed SVG element (absent when
 *   mermaid returned an empty render).
 */
export const renderAndPlaceDiagram = async ({
  appearance,
  code,
  config,
  container,
  rough,
  viewId
}: {
  appearance?: 'light' | 'dark';
  code: string;
  config: MermaidConfig;
  /** Must have an `id` — Svg2Roughjs addresses the container by CSS selector. */
  container: HTMLDivElement;
  rough: boolean;
  viewId: string;
}): Promise<PlacedDiagram> => {
  const containerSelector = `#${container.id}`;
  delete container.dataset.processed;
  // Loaded first, or the plain drawing would show before the sketch of it.
  const sketching = rough ? await import('svg2roughjs') : undefined;
  await loadSiteFont(code, config);
  const rendered = diagramForAppearance(code, config, appearance);
  const { svg, bindFunctions, diagramType } = await renderDiagram(
    rendered.config,
    rendered.code,
    viewId
  );
  if (svg.length === 0) {
    return { diagramType };
  }
  container.innerHTML = svg;
  let graphDiv = document.querySelector<SVGSVGElement>(`#${viewId}`);
  if (!graphDiv) {
    throw new Error('graph-div not found');
  }
  if (sketching) {
    const svg2roughjs = new sketching.Svg2Roughjs(containerSelector);
    svg2roughjs.svg = graphDiv;
    await svg2roughjs.sketch();
    graphDiv.remove();
    const sketch = document.querySelector<SVGSVGElement>(`${containerSelector} > svg`);
    if (!sketch) {
      throw new Error('sketch not found');
    }
    const height = sketch.getAttribute('height');
    const width = sketch.getAttribute('width');
    sketch.setAttribute('id', 'graph-div');
    sketch.setAttribute('height', '100%');
    sketch.setAttribute('width', '100%');
    sketch.setAttribute('viewBox', `0 0 ${width} ${height}`);
    sketch.style.maxWidth = '100%';
    graphDiv = sketch;
  } else {
    graphDiv.setAttribute('height', '100%');
    graphDiv.style.maxWidth = '100%';
    if (bindFunctions) {
      bindFunctions(graphDiv);
    }
  }
  return { diagramType, graphDiv };
};
