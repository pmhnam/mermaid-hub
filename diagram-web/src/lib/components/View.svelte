<script lang="ts">
  import type { State, ValidatedState } from '$/types';
  import type { SourceRange } from '$lib/types';
  import { recordRenderTime, shouldRefreshView } from '$/util/autoSync';
  import { PanZoomState } from '$/util/panZoom';
  import { renderAndPlaceDiagram } from '$/util/renderView';
  import { updateCodeStore, validatedState } from '$/util/state.svelte';
  import { saveStatistics } from '$/util/stats';
  import { annotateSvgSourceNavigation, sourceRangeForSvgTarget } from '$lib/util/sourceNavigation';
  import PreviewErrorOverlay from './PreviewErrorOverlay.svelte';
  import FontAwesome, { mayContainFontAwesome } from '$lib/components/FontAwesome.svelte';
  import uniqueID from 'lodash-es/uniqueId';
  import type { MermaidConfig } from 'mermaid';
  import { mode } from 'mode-watcher';
  import { onMount, untrack, type Snippet } from 'svelte';
  import { applyVisualLayout, setupVisualDragging } from '$/visual/drag';
  import {
    emptyVisualLayout,
    isVisualLayoutSupported,
    layoutEngineFromDocument,
    type LayoutEngine,
    type VisualLayout
  } from '$/visual/layout';
  import CanvasOverlay from './canvas/CanvasOverlay.svelte';
  import SelectionBar from './canvas/SelectionBar.svelte';
  import ViewControls from './canvas/ViewControls.svelte';
  import ViewPills from './canvas/ViewPills.svelte';
  import CanvasTools from './CanvasTools.svelte';
  import LayoutToolbar from './LayoutToolbar.svelte';
  import VisualEditLayer from './VisualEditLayer.svelte';
  import { adapterFor } from '$/visual/edit';
  import { CanvasModel, type CanvasDocument } from '$/visual/canvasModel.svelte';
  import { holdView } from '$/visual/holdView';

  let {
    onSourceSelect,
    panZoomState = new PanZoomState(),
    shouldShowGrid = true,
    editable = false,
    visualLayout,
    onVisualLayoutChange,
    onDocumentChange,
    onComment,
    onFullScreen,
    onLayoutChange,
    controls = false,
    fullScreenHref,
    toolbarStart
  }: {
    /** Show the toolbars for moving around the canvas. */
    controls?: boolean;
    editable?: boolean;
    fullScreenHref?: string;
    onSourceSelect?: (range: SourceRange) => void;
    onVisualLayoutChange?: (layout: VisualLayout) => void;
    onDocumentChange?: (before: CanvasDocument, after: CanvasDocument) => boolean;
    onComment?: (target?: string) => void;
    onFullScreen?: () => void;
    /** Used while the canvas itself cannot be edited (hand-drawn mode). */
    onLayoutChange?: (engine: LayoutEngine) => void;
    panZoomState?: PanZoomState;
    shouldShowGrid?: boolean;
    /** First thing in the top left corner of the canvas. */
    toolbarStart?: Snippet;
    visualLayout?: VisualLayout;
  } = $props();
  let code = '';
  let config = '';
  let container: HTMLDivElement | undefined = $state();
  let rough = $state(false);
  let view: HTMLDivElement | undefined = $state();
  let error = $state<Error | undefined>();
  let errorTimer: ReturnType<typeof setTimeout> | undefined;
  let hasRenderedDiagram = $state(false);
  let disposed = false;
  let navigationMessage = $state('');
  let panZoom = true;
  let manualUpdate = true;
  let renderedDiagramType = '';
  let visualLayoutKey = '';
  let renderedAppearance: 'light' | 'dark' | undefined;
  let removeVisualDragging: (() => void) | undefined;
  let waitForFontAwesomeToLoad: FontAwesome['waitForFontAwesomeToLoad'] | undefined = $state();
  const canvas = new CanvasModel(() => panZoomState, {
    document: (before, after) => {
      if (onDocumentChange) return onDocumentChange(before, after);
      if (
        validatedState.current.code !== before.code ||
        validatedState.current.mermaid !== before.config
      )
        return false;
      updateCodeStore({
        code: after.code,
        mermaid: after.config,
        ...(after.resetView ? { pan: undefined, zoom: undefined } : {}),
        ...(after.visualLayout ? { visualLayout: after.visualLayout } : {})
      });
      return true;
    },
    editable: () => editable,
    layout: (layout) => onVisualLayoutChange?.(layout),
    source: (range) => onSourceSelect?.(range)
  });
  $effect(() => {
    // A drawing of two or three shapes blown up to fill the canvas is awkward to build on.
    panZoomState.maxFitPercent = editable ? 150 : 400;
    panZoomState.fitMargin = editable ? 176 : 96;
    untrack(() => canvas.syncSelection());
  });
  // Diagram types with an adapter can be edited on the canvas itself.
  const canEditOnCanvas = $derived(editable && !rough && Boolean(adapterFor(canvas.type)));

  const showsTools = $derived(
    !rough && hasRenderedDiagram && (canvas.graph.nodes.length > 0 || canEditOnCanvas)
  );
  const movable = $derived(isVisualLayoutSupported(canvas.type));
  const hint = $derived(
    canEditOnCanvas
      ? movable
        ? 'Double-click to edit text or add a shape · Drag to move · Hold Space to pan'
        : 'Click something to edit it · Double-click to edit text · Hold Space to pan'
      : editable
        ? movable
          ? 'Drag to move · Hold Space to pan · Double-click to open source'
          : 'Change this kind of diagram in the code · Double-click to open source'
        : 'Scroll to zoom · Hold Space to pan · Double-click to open source'
  );

  // Set up panZoom state observer to update the store when pan/zoom changes
  const setupPanZoomObserver = () => {
    panZoomState.onPanZoomChange = (pan, zoom) => {
      updateCodeStore({ pan, zoom });
    };
  };

  const handlePanZoom = (state: State, graphDiv: SVGSVGElement) => {
    try {
      panZoomState.updateElement(graphDiv, state);
    } catch (error) {
      console.error('PanZoom error:', error);
    }
  };

  const handleStateChange = async (state: ValidatedState, appearance: 'light' | 'dark') => {
    if (disposed) return;
    const startTime = Date.now();
    if (state.error !== undefined) {
      if (errorTimer) clearTimeout(errorTimer);
      const nextError = state.error;
      errorTimer = setTimeout(() => {
        error = nextError;
      }, 1000);
      return;
    }
    if (errorTimer) clearTimeout(errorTimer);
    error = undefined;
    let diagramType: string | undefined;
    try {
      if (container) {
        manualUpdate = true;
        const currentVisualLayout = visualLayout ?? state.visualLayout;
        // Do not render if there is no change in Code/Config/PanZoom
        if (
          code === state.code &&
          config === state.mermaid &&
          rough === state.rough &&
          panZoom === state.panZoom &&
          renderedAppearance === appearance &&
          visualLayoutKey === JSON.stringify(currentVisualLayout ?? null)
        ) {
          return;
        }

        // Moving nodes or bending an edge only changes positions. Keep the SVG, camera,
        // focus and editor intact instead of running Mermaid's automatic layout again.
        if (
          canvas.svg?.isConnected &&
          code === state.code &&
          config === state.mermaid &&
          rough === state.rough &&
          panZoom === state.panZoom &&
          renderedAppearance === appearance
        ) {
          const next =
            currentVisualLayout ?? emptyVisualLayout(layoutEngineFromDocument(code, config));
          if (applyVisualLayout(canvas.svg, next)) {
            canvas.layout = next;
            canvas.syncSelection();
            visualLayoutKey = JSON.stringify(currentVisualLayout ?? null);
            return;
          }
        }

        if (renderedAppearance === appearance && !shouldRefreshView()) {
          return;
        }

        const nextCode = state.code;
        const nextConfig = state.mermaid;
        const nextPanZoom = state.panZoom ?? true;
        const appearanceViewport =
          renderedAppearance !== appearance && code === nextCode && config === nextConfig
            ? panZoomState.snapshot()
            : undefined;

        const restoreView =
          canvas.keep && !appearanceViewport
            ? holdView(panZoomState, canvas, canvas.keep)
            : undefined;
        canvas.keep = undefined;

        if (mayContainFontAwesome(nextCode)) {
          await waitForFontAwesomeToLoad?.();
        }

        const scroll = view?.parentElement?.scrollTop;
        const { diagramType: detectedDiagramType, graphDiv } = await renderAndPlaceDiagram({
          appearance,
          code: nextCode,
          config: JSON.parse(nextConfig) as MermaidConfig,
          container,
          rough: state.rough,
          viewId: uniqueID('graph-')
        });
        if (disposed) return;
        diagramType = detectedDiagramType;
        code = nextCode;
        config = nextConfig;
        rough = state.rough;
        panZoom = nextPanZoom;
        renderedAppearance = appearance;
        hasRenderedDiagram = true;
        renderedDiagramType = detectedDiagramType ?? '';
        if (graphDiv && detectedDiagramType) {
          annotateSvgSourceNavigation(code, detectedDiagramType, graphDiv);
        }
        removeVisualDragging?.();
        if (graphDiv && !rough)
          canvas.attach(graphDiv, code, config, renderedDiagramType, currentVisualLayout);
        else canvas.destroy();
        removeVisualDragging = setupVisualDragging({
          canRegroup: () => Boolean(canvas.regroup),
          diagramType: detectedDiagramType,
          editable,
          engine: layoutEngineFromDocument(nextCode, nextConfig),
          getLayout: () => canvas.layout,
          layout: currentVisualLayout,
          onChange: (layout) => canvas.commitLayout(layout),
          onGuides: (guides) => {
            canvas.guides = guides;
          },
          onRegroup: (keys, group) => canvas.regroup?.(keys, group) ?? false,
          panZoomState,
          rough: state.rough,
          selection: (key) => canvas.dragKeys(key),
          snap: () => canvas.snap,
          svg: graphDiv
        });
        if (graphDiv && state.panZoom) {
          handlePanZoom(state, graphDiv);
          if (appearanceViewport) panZoomState.restoreViewport(appearanceViewport);
          restoreView?.();
        } else {
          panZoomState.destroy();
        }
        canvas.syncSelection();
        if (view?.parentElement && scroll) {
          view.parentElement.scrollTop = scroll;
        }
        visualLayoutKey = JSON.stringify(currentVisualLayout ?? null);
        error = undefined;
      } else if (manualUpdate) {
        manualUpdate = false;
      }
    } catch (error_) {
      console.error('view fail', error_);
      error = error_ instanceof Error ? error_ : new Error(String(error_));
    }
    const renderTime = Date.now() - startTime;
    saveStatistics({ code, diagramType, isRough: state.rough, renderTime });
    recordRenderTime(renderTime, () => {
      updateCodeStore({ updateDiagram: true });
    });
  };

  onMount(() => {
    setupPanZoomObserver();
    return () => {
      disposed = true;
      if (errorTimer) clearTimeout(errorTimer);
      removeVisualDragging?.();
      canvas.destroy();
      panZoomState.destroy();
      panZoomState.onPanZoomChange = undefined;
    };
  });

  // Queue state changes to avoid race condition
  let pendingStateChange = Promise.resolve();
  $effect(() => {
    const state = validatedState.current;
    const appearance = mode.current === 'dark' ? 'dark' : 'light';
    pendingStateChange = pendingStateChange.then(() =>
      handleStateChange(state, appearance).catch(() => undefined)
    );
  });

  const handleDoubleClick = (event: MouseEvent): void => {
    if (
      !onSourceSelect ||
      rough ||
      panZoomState.isSpacePanning ||
      !(event.target instanceof Element)
    )
      return;
    const range = sourceRangeForSvgTarget(code, renderedDiagramType, event.target);
    if (!range) return;
    event.preventDefault();
    onSourceSelect({ ...range, sourceCode: code });
    const line = code.slice(0, range.start).split('\n').length;
    navigationMessage = `Source selected at line ${line}`;
  };
</script>

<FontAwesome bind:waitForFontAwesomeToLoad />

<div
  id="view"
  bind:this={view}
  role="application"
  aria-label="Interactive diagram preview"
  class:source-navigation={Boolean(onSourceSelect) && !rough}
  class:canvas-presenting={canvas.presenting}
  ondblclick={handleDoubleClick}
  class={[
    'relative h-full w-full [container-type:inline-size]',
    shouldShowGrid && `grid-bg-${mode.current}`
  ]}>
  <div id="container" bind:this={container} class="absolute inset-0 overflow-hidden"></div>
  {#if !rough && hasRenderedDiagram}
    <VisualEditLayer
      model={canvas}
      root={container}
      enabled={editable}
      locked={validatedState.current.error !== undefined}
      {onSourceSelect} />
    {#if showsTools}<CanvasOverlay model={canvas} {editable} />{/if}
  {/if}
  <div
    class="pointer-events-none absolute inset-x-3 top-3 z-30 flex flex-wrap items-start justify-between gap-2">
    <div class="pointer-events-auto flex items-start gap-2">
      {#if !canvas.presenting}{@render toolbarStart?.()}{/if}
      {#if showsTools}<CanvasTools model={canvas} {editable} />{/if}
    </div>
    {#if editable && hasRenderedDiagram && !canvas.presenting}
      <div class="pointer-events-auto ml-auto max-w-full">
        {#if !rough}<ViewPills model={canvas} />
        {:else if onLayoutChange}
          <div data-canvas-chrome>
            <LayoutToolbar
              pill
              code={validatedState.current.code}
              config={validatedState.current.mermaid}
              diagramType={validatedState.current.diagramType}
              onChange={onLayoutChange} />
          </div>
        {/if}
      </div>
    {/if}
  </div>
  {#if controls && hasRenderedDiagram}
    <div class={['absolute right-3 z-20', editable ? 'top-28 @min-[44rem]:top-16' : 'top-3']}>
      <ViewControls {panZoomState} {fullScreenHref} {onFullScreen} />
    </div>
  {/if}
  {#if !rough && hasRenderedDiagram && (showsTools || editable)}
    <div
      class="pointer-events-none absolute inset-x-3 bottom-14 z-30 flex flex-col items-center gap-2 @min-[52rem]:bottom-3 @min-[52rem]:px-52">
      {#if canvas.message}
        <p
          class="canvas-panel pointer-events-auto flex max-w-md items-center gap-2 px-3 py-2 text-xs"
          role="status">
          {canvas.message}<button
            class="rounded px-1 hover:bg-muted"
            aria-label="Dismiss message"
            onclick={() => (canvas.message = '')}>×</button>
        </p>
      {/if}
      {#if canvas.selected.length && !canvas.presenting}
        <SelectionBar model={canvas} {editable} {onComment} />
      {:else if onSourceSelect && !canvas.presenting}
        <p
          class="hidden max-w-full rounded-full border bg-background/90 px-3 py-1 text-center text-xs text-muted-foreground @min-[64rem]:block">
          {hint}
        </p>
      {/if}
    </div>
  {/if}
  {#if onSourceSelect}<span class="sr-only" role="status">{navigationMessage}</span>{/if}
  {#if error}
    <PreviewErrorOverlay
      {error}
      hasPreviousDiagram={hasRenderedDiagram}
      onSourceSelect={error && validatedState.current.errorSource === 'code'
        ? onSourceSelect
        : undefined}
      range={validatedState.current.errorRange} />
  {/if}
</div>

<style>
  .canvas-presenting {
    position: fixed;
    inset: 0;
    z-index: 100;
    background-color: var(--background);
  }
  #view:fullscreen {
    background-color: var(--background);
  }
  #view :global(.canvas-selected > rect),
  #view :global(.canvas-selected > polygon),
  #view :global(.canvas-selected .basic.label-container) {
    stroke: var(--canvas-select) !important;
    stroke-width: 3px !important;
  }
  #view :global(.canvas-selected.attribute-name),
  #view :global(.canvas-selected.attribute-type) {
    text-decoration: underline;
    filter: drop-shadow(0 0 2px #38bdf8);
  }
  #view :global(path.canvas-selected),
  #view :global(path.canvas-related) {
    stroke: var(--canvas-select) !important;
    /* ER cardinality markers scale with stroke width; highlight without enlarging them. */
    filter: drop-shadow(0 0 1px var(--canvas-select));
  }
  #view :global(path[data-ve-selected]),
  #view :global(line[data-ve-selected]) {
    stroke: var(--canvas-select) !important;
    filter: drop-shadow(0 0 1px var(--canvas-select));
  }
  #view :global(g[data-ve-kind]:hover) {
    filter: drop-shadow(0 0 1.5px var(--canvas-select));
  }
  #view :global(.canvas-drop-target > rect),
  #view :global(.canvas-drop-target > path) {
    stroke: var(--canvas-select) !important;
    stroke-width: 3px !important;
    stroke-dasharray: 8 4;
  }
  #container :global(svg:focus) {
    outline: none;
  }
  #container:has(:global(svg:focus-visible)) {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--canvas-select) 60%, transparent);
  }
  #view :global(.canvas-dimmed) {
    opacity: 0.16;
  }
  #view :global(svg.pan-tool),
  #view :global(svg.pan-tool *),
  #view :global(svg.space-pan),
  #view :global(svg.space-pan *) {
    cursor: grab !important;
  }
  #view :global(svg.space-panning),
  #view :global(svg.space-panning *) {
    cursor: grabbing !important;
  }
  .source-navigation :global([data-source-start]) {
    cursor: pointer;
  }
  .source-navigation :global(.attribute-name:hover),
  .source-navigation :global(.attribute-type:hover),
  .source-navigation :global(.attribute-keys:hover),
  .source-navigation :global(.attribute-comment:hover),
  .source-navigation :global(.edgeLabel .label[data-source-start]:hover) {
    text-decoration: underline;
  }
  .grid-bg-light {
    background-size: 30px 30px;
    background-image: radial-gradient(circle, #e4e4e48c 2px, #0000 2px);
  }

  .grid-bg-dark {
    background-size: 30px 30px;
    background-image: radial-gradient(circle, #46464646 2px, #0000 2px);
  }
</style>
