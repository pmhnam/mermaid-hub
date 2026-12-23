<script lang="ts">
  /** Moving around the canvas: hand tool, zoom, fit and full screen. */
  import type { PanZoomState } from '$/util/panZoom';
  import HandIcon from '~icons/mdi/hand-back-right-outline';
  import FullscreenIcon from '~icons/mdi/arrow-expand-all';
  import ZoomInIcon from '~icons/material-symbols/zoom-in-rounded';
  import ZoomOutIcon from '~icons/material-symbols/zoom-out-rounded';

  let {
    fullScreenHref,
    onFullScreen,
    panZoomState
  }: {
    /** Opens a page of its own; otherwise `onFullScreen` handles the button. */
    fullScreenHref?: string;
    onFullScreen?: () => void;
    panZoomState: PanZoomState;
  } = $props();

  let enabled = $state(false);
  let panTool = $state(false);
  $effect(() =>
    panZoomState.subscribe(() => {
      enabled = Boolean(panZoomState.snapshot());
      panTool = panZoomState.isPanTool;
    })
  );
</script>

<div
  data-canvas-chrome
  data-testid="view-controls"
  class="canvas-bar controls flex flex-col p-1"
  role="toolbar"
  aria-orientation="vertical"
  aria-label="View controls">
  <button
    class="canvas-button"
    title="Hand tool: drag to move around (H)"
    aria-label="Hand tool"
    aria-pressed={panTool}
    onclick={() => panZoomState.setPanTool(!panTool)}><HandIcon class="size-[22px]" /></button>
  <button
    class="canvas-button"
    title="Zoom out"
    disabled={!enabled}
    onclick={() => panZoomState.zoomOut()}><ZoomOutIcon class="size-[22px]" /></button>
  <button
    class="canvas-button"
    title="Zoom in"
    disabled={!enabled}
    onclick={() => panZoomState.zoomIn()}><ZoomInIcon class="size-[22px]" /></button>
  <button
    class="canvas-button text-[13px] font-bold"
    title="Reset view"
    aria-label="Reset view"
    onclick={() => panZoomState.reset()}>1:1</button>
  {#if fullScreenHref}
    <a class="canvas-button" title="Full screen" href={fullScreenHref} target="_blank"
      ><FullscreenIcon class="size-5" /></a>
  {:else if onFullScreen}
    <button class="canvas-button" title="Full screen" onclick={onFullScreen}
      ><FullscreenIcon class="size-5" /></button>
  {/if}
</div>

<style>
  .controls .canvas-button {
    width: 2.625rem;
    height: 2.75rem;
  }
  @container (max-width: 40rem) or (max-height: 26rem) {
    .controls .canvas-button {
      width: 2.125rem;
      height: 2.125rem;
    }
  }
</style>
