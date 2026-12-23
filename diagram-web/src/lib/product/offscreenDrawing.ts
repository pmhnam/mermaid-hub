import { PanZoomState } from '$/util/panZoom';
import { setupVisualDragging } from '$/visual/drag';
import { layoutEngineFromDocument, type VisualLayout } from '$/visual/layout';

/** Space left around the drawing once nodes were moved by hand. */
const MARGIN = 8;

/**
 * Turns the output of Mermaid into an element with nodes and lines where the user put them.
 * Measuring needs the page, so the drawing is in the document for a moment, out of sight.
 */
export const drawingFromSvg = (
  svg: string,
  diagram: {
    code: string;
    config: string;
    type: string;
    visualLayout?: VisualLayout | null;
  }
): SVGSVGElement => {
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;visibility:hidden';
  holder.innerHTML = svg;
  const drawing = holder.querySelector('svg');
  if (!drawing) throw new Error('Nothing was drawn.');
  const { visualLayout } = diagram;
  const moved =
    visualLayout && Object.keys({ ...visualLayout.offsets, ...visualLayout.edgeRoutes }).length > 0;
  if (!moved) return drawing;
  document.body.append(holder);
  try {
    setupVisualDragging({
      diagramType: diagram.type,
      editable: false,
      engine: layoutEngineFromDocument(diagram.code, diagram.config),
      layout: visualLayout,
      panZoomState: new PanZoomState(),
      rough: false,
      svg: drawing
    })();
    const box = drawing.getBBox();
    drawing.setAttribute(
      'viewBox',
      [box.x - MARGIN, box.y - MARGIN, box.width + MARGIN * 2, box.height + MARGIN * 2].join(' ')
    );
    return drawing;
  } finally {
    holder.remove();
  }
};
