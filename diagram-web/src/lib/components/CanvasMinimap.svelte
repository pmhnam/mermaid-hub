<script lang="ts">
  import type { CanvasModel } from '$/visual/canvasModel.svelte';
  import { elementBounds, unionBounds, type Bounds } from '$/visual/canvasGraph';
  import type { CanvasViewport } from '$/util/panZoom';
  import MapIcon from '~icons/material-symbols/map-outline-rounded';
  let { model }: { model: CanvasModel } = $props();
  let open = $state(false);
  let frame = $state.raw<CanvasViewport>();
  let nodes = $state.raw<{ id: string; bounds: Bounds }[]>([]);
  const boundsOf = $derived(new Map(nodes.map((node) => [node.id, node.bounds])));
  let map: SVGSVGElement | undefined = $state();
  // Nodes only move with a new drawing or layout. The camera moves many times a second.
  const placement = $derived({ graph: model.graph, layout: model.layout });
  $effect(() => {
    const { graph } = placement;
    if (!open) return;
    let isMeasured = false;
    return model.camera.subscribe(() => {
      frame = model.camera.snapshot();
      const viewport = model.camera.viewport();
      if (isMeasured || !viewport) return;
      nodes = graph.nodes.map((node) => ({
        bounds: elementBounds(node.elements[0], viewport),
        id: node.id
      }));
      isMeasured = true;
    });
  });
  const bounds = $derived(
    unionBounds([...nodes.map((node) => node.bounds), ...(frame ? [frame.bounds] : [])])
  );
  const navigate = (event: PointerEvent) => {
    if (!map || !bounds || !frame) return;
    const matrix = map.getScreenCTM()?.inverse();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    model.camera.centerOn(point.x, point.y);
  };
</script>

{#if model.graph.nodes.length}
  <div data-canvas-chrome class="canvas-bar" data-testid="canvas-minimap">
    <button
      class="flex w-full items-center justify-center gap-1 rounded-xl px-3 py-1.5 text-xs"
      aria-expanded={open}
      onclick={() => (open = !open)}><MapIcon class="size-4" />Minimap {open ? '−' : '+'}</button>
    {#if open && bounds && frame}
      <svg
        bind:this={map}
        width="176"
        height="112"
        viewBox={`${bounds.x - 20} ${bounds.y - 20} ${bounds.width + 40} ${bounds.height + 40}`}
        role="img"
        aria-label="Diagram minimap; click to navigate"
        class="cursor-crosshair touch-none"
        onpointerdown={(event) => {
          event.preventDefault();
          map?.setPointerCapture(event.pointerId);
          navigate(event);
        }}
        onpointermove={(event) => {
          if (map?.hasPointerCapture(event.pointerId)) navigate(event);
        }}>
        {#each model.graph.edges as edge (edge.id)}
          {@const from = boundsOf.get(edge.nodeIds[0])}
          {@const to = boundsOf.get(edge.nodeIds[1])}
          {#if from && to}<line
              x1={from.x + from.width / 2}
              y1={from.y + from.height / 2}
              x2={to.x + to.width / 2}
              y2={to.y + to.height / 2}
              stroke="#94a3b8"
              vector-effect="non-scaling-stroke" />{/if}
        {/each}
        {#each nodes as node (node.id)}<rect
            {...node.bounds}
            rx="3"
            fill={model.nodeIds.includes(node.id) ? '#0284c7' : '#94a3b8'} />{/each}
        <rect
          {...frame.bounds}
          fill="#38bdf81a"
          stroke="#0284c7"
          vector-effect="non-scaling-stroke" />
      </svg>
    {/if}
  </div>
{/if}
