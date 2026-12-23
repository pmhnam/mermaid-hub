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
  class="canvas-bar canvas-rail"
  role="toolbar"
  aria-orientation="vertical"
  aria-label="View controls">
  <button
    class="canvas-button canvas-tip"
    data-tip="Hand tool (H)"
    data-tip-side="left"
    aria-label="Hand tool"
    aria-pressed={panTool}
    onclick={() => panZoomState.setPanTool(!panTool)}><HandIcon class="size-[23px]" /></button>
  <button
    class="canvas-button canvas-tip"
    data-tip="Zoom out"
    data-tip-side="left"
    aria-label="Zoom out"
    disabled={!enabled}
    onclick={() => panZoomState.zoomOut()}><ZoomOutIcon class="size-[23px]" /></button>
  <button
    class="canvas-button canvas-tip"
    data-tip="Zoom in"
    data-tip-side="left"
    aria-label="Zoom in"
    disabled={!enabled}
    onclick={() => panZoomState.zoomIn()}><ZoomInIcon class="size-[23px]" /></button>
  <button
    class="canvas-button canvas-tip text-sm font-bold"
    data-tip="Reset view"
    data-tip-side="left"
    aria-label="Reset view"
    onclick={() => panZoomState.reset()}>1:1</button>
  {#if fullScreenHref}
    <a
      class="canvas-button canvas-tip"
      data-tip="Full screen"
      data-tip-side="left"
      aria-label="Full screen"
      href={fullScreenHref}
      target="_blank"><FullscreenIcon class="size-5" /></a>
  {:else if onFullScreen}
    <button
      class="canvas-button canvas-tip"
      data-tip="Full screen"
      data-tip-side="left"
      aria-label="Full screen"
      onclick={onFullScreen}><FullscreenIcon class="size-5" /></button>
  {/if}
</div>
