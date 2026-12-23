<script lang="ts">
  /** Contents of the color, border and ready-made style popovers of the floating toolbar. */
  import {
    BORDER_STYLES,
    borderPatch,
    currentBorder,
    fillPatch,
    STYLE_PRESETS
  } from '$/visual/colors';
  import type { EditOp, EditPanel } from '$/visual/edit/types';
  import Swatches from './Swatches.svelte';

  let {
    onop,
    panel
  }: {
    onop: (op: EditOp) => void;
    panel: Exclude<EditPanel, { kind: 'image' | 'shapes' }>;
  } = $props();

  const property = $derived(panel.property ?? 'fill');
  const border = $derived(currentBorder(panel.style));
</script>

{#if panel.kind === 'color'}
  <Swatches
    allowNone
    value={panel.style[property]}
    onpick={(color) =>
      onop(
        panel.op(property === 'fill' ? fillPatch(color, panel.style) : { [property]: color })
      )} />
{:else if panel.kind === 'border'}
  <h3 class="mb-1 text-[11px] font-semibold text-muted-foreground">Border style</h3>
  <div class="mb-3 grid grid-cols-7 gap-0.5">
    {#each BORDER_STYLES as option (option.id)}
      <button
        class="canvas-tile h-8"
        title={option.label}
        aria-label={option.label}
        aria-pressed={border === option.id}
        onclick={() => onop(panel.op(borderPatch(option)))}>
        <svg viewBox="0 0 24 24" class="size-6" aria-hidden="true">
          {#if option.id === 'none'}
            <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.5" />
            <path d="M6.5 17.5l11-11" stroke="currentColor" stroke-width="1.5" />
          {:else}
            <path
              d="M3 12h18"
              stroke="currentColor"
              stroke-width={Number.parseInt(option.width, 10) + 0.5}
              stroke-dasharray={option.dash ? '4 3' : undefined} />
          {/if}
        </svg>
      </button>
    {/each}
  </div>
  <h3 class="mb-2 text-[11px] font-semibold text-muted-foreground">Border color</h3>
  <Swatches
    allowNone
    value={panel.style.stroke}
    onpick={(color) => onop(panel.op({ stroke: color }))} />
{:else}
  <div class="grid grid-cols-3 gap-2">
    {#each STYLE_PRESETS as preset (preset.label)}
      <button
        class="rounded-lg border-2 px-2 py-2 text-xs font-medium hover:brightness-95"
        style:background-color={preset.patch.fill}
        style:border-color={preset.patch.stroke}
        style:color={preset.patch.color}
        aria-pressed={panel.style.fill === preset.patch.fill &&
          panel.style.stroke === preset.patch.stroke}
        onclick={() => onop(panel.op({ ...preset.patch }))}>{preset.label}</button>
    {/each}
  </div>
  <button
    class="mt-3 w-full rounded-md border px-2 py-1.5 text-xs hover:bg-muted"
    onclick={() =>
      onop(
        panel.op({
          color: null,
          fill: null,
          stroke: null,
          'stroke-dasharray': null,
          'stroke-width': null
        })
      )}>Clear style</button>
{/if}
