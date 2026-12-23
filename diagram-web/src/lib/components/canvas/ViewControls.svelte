<script lang="ts">
  /** Moving around the canvas: hand tool, zoom, fit and full screen. */
  import * as Popover from '$/components/ui/popover';
  import type { PanZoomState } from '$/util/panZoom';
  import FullscreenIcon from '~icons/material-symbols/fullscreen-rounded';
  import HandIcon from '~icons/material-symbols/pan-tool-outline-rounded';
  import FitIcon from '~icons/material-symbols/fit-screen-outline-rounded';
  import ZoomInIcon from '~icons/material-symbols/add-rounded';
  import ZoomOutIcon from '~icons/material-symbols/remove-rounded';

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

  let percent = $state(100);
  let enabled = $state(false);
  let hasSelection = $state(false);
  let panTool = $state(false);
  $effect(() =>
    panZoomState.subscribe(() => {
      const value = panZoomState.snapshot();
      enabled = Boolean(value);
      percent = Math.round(value?.percent ?? 100);
      hasSelection = panZoomState.hasSelection;
      panTool = panZoomState.isPanTool;
    })
  );
  const portalTo = (): Element => document.fullscreenElement ?? document.body;
</script>

<div
  data-canvas-chrome
  data-testid="view-controls"
  class="canvas-bar flex flex-col gap-0.5 p-1"
  role="toolbar"
  aria-orientation="vertical"
  aria-label="View controls">
  <button
    class="canvas-button"
    title="Hand tool: drag to move around (H)"
    aria-label="Hand tool"
    aria-pressed={panTool}
    onclick={() => panZoomState.setPanTool(!panTool)}><HandIcon class="size-5" /></button>
  <button
    class="canvas-button hidden sm:inline-flex"
    title="Zoom in"
    disabled={!enabled}
    onclick={() => panZoomState.zoomIn()}><ZoomInIcon class="size-5" /></button>
  <Popover.Root>
    <Popover.Trigger
      class="canvas-button px-0 text-[11px] tabular-nums"
      disabled={!enabled}
      aria-label="Zoom options">{percent}%</Popover.Trigger>
    <Popover.Content
      side="left"
      sideOffset={10}
      portalProps={{ to: portalTo() }}
      class="canvas-panel w-44 p-1">
      <label class="flex items-center gap-2 px-2 py-1.5 text-xs"
        >Zoom %<input
          class="w-20 rounded border bg-background p-1"
          aria-label="Zoom percentage"
          type="number"
          min="5"
          max="400"
          value={percent}
          onchange={(event) =>
            panZoomState.setPercent(Number(event.currentTarget.value))} /></label>
      {#each [50, 100, 200] as value (value)}<button
          class="block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
          onclick={() => panZoomState.setPercent(value)}>{value}%</button
        >{/each}
      <button
        class="block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
        onclick={() => panZoomState.reset()}>Fit all</button>
      <button
        class="block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-40"
        disabled={!hasSelection}
        onclick={() => panZoomState.fitSelection()}>Fit selection</button>
    </Popover.Content>
  </Popover.Root>
  <button
    class="canvas-button hidden sm:inline-flex"
    title="Zoom out"
    disabled={!enabled}
    onclick={() => panZoomState.zoomOut()}><ZoomOutIcon class="size-5" /></button>
  <button class="canvas-button" title="Reset view" onclick={() => panZoomState.reset()}
    ><FitIcon class="size-5" /></button>
  {#if fullScreenHref}
    <a class="canvas-button" title="Full screen" href={fullScreenHref} target="_blank"
      ><FullscreenIcon class="size-5" /></a>
  {:else if onFullScreen}
    <button class="canvas-button" title="Full screen" onclick={onFullScreen}
      ><FullscreenIcon class="size-5" /></button>
  {/if}
</div>
