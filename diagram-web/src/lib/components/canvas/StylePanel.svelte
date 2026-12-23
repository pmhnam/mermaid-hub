<script lang="ts">
  /** Contents of the color, border, text and ready-made style popovers of the floating toolbar. */
  import {
    BORDER_STYLES,
    borderPatch,
    currentBorder,
    fillPatch,
    FONT_SIZES,
    STYLE_PRESETS
  } from '$/visual/colors';
  import type { EditOp, EditPanel } from '$/visual/edit/types';
  import NoneIcon from './NoneIcon.svelte';
  import Swatches from './Swatches.svelte';

  let {
    onop,
    panel
  }: {
    onop: (op: EditOp) => void;
    panel: Exclude<EditPanel, { kind: 'image' | 'shapes' | 'size' }>;
  } = $props();

  const property = $derived(panel.property ?? 'fill');
  const border = $derived(currentBorder(panel.style));
  const bold = $derived(/^(bold|[6-9]00)$/.test(panel.style['font-weight'] ?? ''));
  const italic = $derived(panel.style['font-style'] === 'italic');
</script>

{#if panel.kind === 'color'}
  <h2 class="canvas-title">{panel.title}</h2>
  <Swatches
    value={panel.style[property]}
    onpick={(color) =>
      onop(
        panel.op(property === 'fill' ? fillPatch(color, panel.style) : { [property]: color })
      )} />
{:else if panel.kind === 'border'}
  {#if !panel.onlyColors}
    <h2 class="canvas-title">Border style</h2>
    <div class="mb-6 grid grid-cols-6 justify-items-center gap-y-2">
      {#each BORDER_STYLES as option (option.id)}
        <button
          class="canvas-tile size-8"
          title={option.label}
          aria-label={option.label}
          aria-pressed={border === option.id}
          onclick={() => onop(panel.op(borderPatch(option)))}>
          {#if option.id === 'none'}<NoneIcon />
          {:else}
            <svg viewBox="0 0 24 24" class="size-6" aria-hidden="true">
              <path
                d="M2 12h20"
                stroke="currentColor"
                stroke-width={{ '1px': 1.25, '2px': 2, '4px': 3.25 }[option.width]}
                stroke-dasharray={option.dash ? '5.2 2.2' : undefined} />
            </svg>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
  <h2 class="canvas-title">Border color</h2>
  <Swatches value={panel.style.stroke} onpick={(color) => onop(panel.op({ stroke: color }))} />
{:else if panel.kind === 'text'}
  {#if !panel.onlyColors}
    <h2 class="canvas-title">Formatting</h2>
    <div class="mb-6 flex gap-2 pl-1">
      <button
        class="canvas-tile size-8 text-lg font-extrabold"
        title="Bold"
        aria-label="Bold"
        aria-pressed={bold}
        onclick={() => onop(panel.op({ 'font-weight': bold ? null : 'bold' }))}>B</button>
      <button
        class="canvas-tile size-8 font-serif text-lg font-bold italic"
        title="Italic"
        aria-label="Italic"
        aria-pressed={italic}
        onclick={() => onop(panel.op({ 'font-style': italic ? null : 'italic' }))}>I</button>
    </div>
  {/if}
  <h2 class="canvas-title">Text color</h2>
  <Swatches value={panel.style.color} onpick={(color) => onop(panel.op({ color }))} />
  {#if !panel.onlyColors}
    <h2 class="canvas-title mt-6">Font size</h2>
    <div class="flex gap-2 pl-1">
      {#each FONT_SIZES as size (size.id)}
        <button
          class="canvas-tile size-8 font-semibold"
          style:font-size={{ large: '1.1875rem', medium: '0.9375rem', small: '0.75rem' }[size.id]}
          title={size.label}
          aria-label={size.label}
          aria-pressed={(panel.style['font-size'] ?? null) === size.value}
          onclick={() => onop(panel.op({ 'font-size': size.value }))}>Aa</button>
      {/each}
    </div>
  {/if}
{:else}
  <h2 class="mb-4 text-[17px] font-bold">Apply style</h2>
  <div class="grid grid-cols-3 gap-x-5 gap-y-3.5">
    {#each STYLE_PRESETS as preset (preset.label)}
      <button
        class="preset h-9 border text-[15px]"
        style:background-color={preset.patch.fill}
        style:border-color={preset.patch.stroke}
        style:color={preset.patch.color}
        aria-pressed={panel.style.fill === preset.patch.fill &&
          panel.style.stroke === preset.patch.stroke}
        onclick={() => onop(panel.op({ ...preset.patch }))}>{preset.label}</button>
    {/each}
  </div>
  <button
    class="canvas-pill mt-5 w-full font-semibold"
    onclick={() =>
      onop(
        panel.op({
          color: null,
          fill: null,
          'font-size': null,
          'font-style': null,
          'font-weight': null,
          stroke: null,
          'stroke-dasharray': null,
          'stroke-width': null
        })
      )}>Clear style</button>
{/if}

<style>
  .preset {
    box-shadow: 4px 4px 0 hsl(192 14% 50% / 0.22);
  }
  .preset:hover {
    box-shadow: 4px 4px 0 hsl(192 20% 45% / 0.45);
  }
  .preset[aria-pressed='true'],
  .preset:focus-visible {
    outline: 2px solid var(--canvas-select);
    outline-offset: 2px;
  }
</style>
