<script lang="ts">
  /** Things drawn over the canvas itself: context menu, minimap and alignment guides. */
  import type { CanvasViewport } from '$/util/panZoom';
  import type { CanvasModel } from '$/visual/canvasModel.svelte';
  import CanvasMinimap from '../CanvasMinimap.svelte';

  let { editable, model }: { editable: boolean; model: CanvasModel } = $props();
  let viewport = $state<CanvasViewport>();
  $effect(() =>
    model.camera.subscribe(() => {
      viewport = model.camera.snapshot();
    })
  );
</script>

{#if model.menu}<div
    data-canvas-tools
    class="canvas-panel absolute z-40 w-44 p-1 text-sm"
    style:left={`${model.menu.x}px`}
    style:top={`${model.menu.y}px`}
    role="menu">
    <button
      class="result"
      role="menuitem"
      onclick={() => {
        model.source();
        model.menu = undefined;
      }}>Go to source</button>
    <button
      class="result"
      role="menuitem"
      onclick={() => {
        model.camera.fitSelection();
        model.menu = undefined;
      }}>Fit selection</button>
    <button
      class="result"
      role="menuitem"
      onclick={() => {
        model.focus(1);
        model.menu = undefined;
      }}>Focus related</button>
    <button
      class="result"
      role="menuitem"
      onclick={() => {
        model.panel = 'properties';
        model.menu = undefined;
      }}>Properties</button>
    {#if editable && model.selectedEdge}<button
        class="result"
        role="menuitem"
        onclick={() => {
          model.addEdgeBend();
          model.menu = undefined;
        }}>Add bend</button
      ><button
        class="result"
        role="menuitem"
        onclick={() => {
          model.resetEdgeRoute();
          model.menu = undefined;
        }}>Reset line</button
      >{/if}
    {#if editable && !model.selectedEdge}<button
        class="result"
        role="menuitem"
        onclick={() => {
          model.resetPositions();
          model.menu = undefined;
        }}>Reset positions</button
      >{/if}
  </div>{/if}
{#if !model.presenting}<CanvasMinimap {model} />{/if}
{#if viewport && (model.guides.x !== undefined || model.guides.y !== undefined)}
  <svg
    class="pointer-events-none absolute inset-x-0 z-10 w-full"
    style:top={`${viewport.offset.y}px`}
    height={(viewport.bounds.height * viewport.percent) / 100}
    aria-hidden="true">
    {#if model.guides.x !== undefined}<line
        x1={((model.guides.x - viewport.bounds.x) * viewport.percent) / 100}
        x2={((model.guides.x - viewport.bounds.x) * viewport.percent) / 100}
        y1="0"
        y2="100%"
        stroke="#0284c7"
        stroke-dasharray="4" />{/if}
    {#if model.guides.y !== undefined}<line
        y1={((model.guides.y - viewport.bounds.y) * viewport.percent) / 100}
        y2={((model.guides.y - viewport.bounds.y) * viewport.percent) / 100}
        x1="0"
        x2="100%"
        stroke="#0284c7"
        stroke-dasharray="4" />{/if}
  </svg>
{/if}

<style>
  .result {
    display: block;
    width: 100%;
    border-radius: 0.5rem;
    padding: 0.45rem;
    text-align: left;
  }
  .result:hover {
    background: var(--muted);
  }
</style>
