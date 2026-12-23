<script lang="ts">
  /** How large the diagram is drawn, with the sizes and fits to choose from. */
  import * as Popover from '$/components/ui/popover';
  import type { PanZoomState } from '$/util/panZoom';

  let { panZoomState }: { panZoomState: PanZoomState } = $props();

  let percent = $state(100);
  let enabled = $state(false);
  let hasSelection = $state(false);
  $effect(() =>
    panZoomState.subscribe(() => {
      const value = panZoomState.snapshot();
      enabled = Boolean(value);
      percent = Math.round(value?.percent ?? 100);
      hasSelection = panZoomState.hasSelection;
    })
  );
  const portalTo = (): Element => document.fullscreenElement ?? document.body;
  const option =
    'block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--canvas-bar-hover)] disabled:opacity-40';
</script>

<Popover.Root>
  <Popover.Trigger
    class="canvas-button canvas-tip min-w-12 px-1 text-xs tabular-nums"
    disabled={!enabled}
    data-tip="Zoom options"
    data-tip-side="top"
    aria-label="Zoom options">{percent}%</Popover.Trigger>
  <Popover.Content
    side="top"
    align="start"
    sideOffset={10}
    portalProps={{ to: portalTo() }}
    class="canvas-panel w-44 p-1">
    <label class="flex items-center gap-2 px-2 py-1.5 text-xs"
      >Zoom %<input
        class="w-20 rounded-lg border-2 border-[var(--canvas-pill-active)] bg-transparent p-1"
        aria-label="Zoom percentage"
        type="number"
        min="5"
        max="400"
        value={percent}
        onchange={(event) => panZoomState.setPercent(Number(event.currentTarget.value))} /></label>
    {#each [50, 100, 200] as value (value)}<button
        class={option}
        onclick={() => panZoomState.setPercent(value)}>{value}%</button
      >{/each}
    <button class={option} onclick={() => panZoomState.reset()}>Fit all</button>
    <button class={option} disabled={!hasSelection} onclick={() => panZoomState.fitSelection()}
      >Fit selection</button>
  </Popover.Content>
</Popover.Root>
