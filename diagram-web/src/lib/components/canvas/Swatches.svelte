<script lang="ts">
  import { SWATCHES, toHex } from '$/visual/colors';
  import AddIcon from '~icons/material-symbols/add-rounded';
  import NoneIcon from './NoneIcon.svelte';

  let {
    onpick,
    value
  }: {
    /** `null` goes back to the color of the theme. */
    onpick: (color: string | null) => void;
    value?: string;
  } = $props();

  const current = $derived(toHex(value) ?? value);
  const custom = $derived(
    current !== undefined && !SWATCHES.some((swatch) => swatch.value === current)
  );
</script>

<div class="grid grid-cols-6 justify-items-center gap-y-2">
  <button
    class="canvas-tile size-8"
    title="Default"
    aria-label="Default"
    aria-pressed={value === undefined}
    onclick={() => onpick(null)}><NoneIcon /></button>
  {#each SWATCHES as swatch (swatch.value)}
    <button
      class="canvas-tile size-8"
      title={swatch.label}
      aria-label={swatch.label}
      aria-pressed={current === swatch.value}
      onclick={() => onpick(swatch.value)}
      ><span class="swatch" style:background-color={swatch.value}></span></button>
  {/each}
  <label
    class={[
      'canvas-tile relative size-8 cursor-pointer focus-within:outline-2 focus-within:outline-[var(--canvas-select)]',
      custom && 'bg-[var(--canvas-pill-hover)]'
    ]}
    title="Custom color">
    {#if custom}<span class="swatch" style:background-color={current}></span>
    {:else}<span class="grid size-6 place-items-center rounded-full bg-[var(--canvas-pill-hover)]"
        ><AddIcon class="size-5" /></span
      >{/if}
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
    width: 1.5rem;
    height: 1.5rem;
    border: 1px solid color-mix(in srgb, currentColor 16%, transparent);
    border-radius: 9999px;
  }
</style>
