<script lang="ts">
  import { SWATCHES, toHex } from '$/visual/colors';
  import AddIcon from '~icons/material-symbols/add';

  let {
    allowNone = false,
    onpick,
    value
  }: {
    /** Offer "Default", which goes back to the color of the theme. */
    allowNone?: boolean;
    onpick: (color: string | null) => void;
    value?: string;
  } = $props();

  const current = $derived(toHex(value) ?? value);
  const custom = $derived(
    current !== undefined && !SWATCHES.some((swatch) => swatch.value === current)
  );
</script>

<div class="grid grid-cols-6 gap-2">
  {#each SWATCHES as swatch (swatch.value)}
    <button
      class="swatch"
      style:background-color={swatch.value}
      title={swatch.label}
      aria-label={swatch.label}
      aria-pressed={current === swatch.value}
      onclick={() => onpick(swatch.value)}></button>
  {/each}
</div>
<div class="mt-3 flex items-center gap-2 border-t pt-3 text-xs">
  {#if allowNone}
    <button
      class="rounded-md border px-2 py-1 hover:bg-muted"
      aria-pressed={value === undefined}
      onclick={() => onpick(null)}>Default</button>
  {/if}
  <label
    class="relative ml-auto flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 hover:bg-muted">
    {#if custom}
      <span class="size-3.5 rounded-full border" style:background-color={current}></span>
    {:else}<AddIcon class="size-3.5" />{/if}Custom
    <input
      type="color"
      class="absolute inset-0 size-full cursor-pointer opacity-0"
      aria-label="Custom color"
      value={toHex(value) ?? '#2962ff'}
      onchange={(event) => onpick(event.currentTarget.value)} />
  </label>
</div>

<style>
  .swatch {
    width: 1.75rem;
    height: 1.75rem;
    border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
    border-radius: 9999px;
    transition: transform 0.1s;
  }
  .swatch:hover {
    transform: scale(1.12);
  }
  .swatch[aria-pressed='true'],
  .swatch:focus-visible {
    outline: 2px solid var(--canvas-select);
    outline-offset: 2px;
  }
</style>
