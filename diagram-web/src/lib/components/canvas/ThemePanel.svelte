<script lang="ts">
  import { MERMAID_THEMES } from '$/constants';
  import { themeName } from '$/util/themeName';
  import { darkVariant } from '$/util/diagramAppearance';
  import type { CanvasModel } from '$/visual/canvasModel.svelte';
  import { documentConfig, setDocumentConfig } from '$/visual/documentEdits';
  import { isVisualLayoutSupported } from '$/visual/layout';
  import { mode, setMode } from 'mode-watcher';
  import LightIcon from '~icons/material-symbols/light-mode-outline-rounded';
  import DarkIcon from '~icons/material-symbols/dark-mode-outline-rounded';

  let { model }: { model: CanvasModel } = $props();

  type Theme = (typeof MERMAID_THEMES)[number];
  const rainbow = 'linear-gradient(90deg, #0042eb, #ff0033)';
  /** Node fill, border and text of each theme. */
  const colors: Record<Theme, { fill: string; stroke: string; text: string }> = {
    dark: { fill: '#1f2020', stroke: '#81868c', text: '#ffffff' },
    default: { fill: '#ececff', stroke: '#b9a9f0', text: '#28253d' },
    forest: { fill: '#cde498', stroke: '#8fae62', text: '#1c2b10' },
    neo: { fill: '#ffffff', stroke: rainbow, text: '#28253d' },
    'neo-dark': { fill: '#201f1f', stroke: rainbow, text: '#ffffff' },
    neutral: { fill: '#eeeeee', stroke: '#c4c4c4', text: '#28253d' },
    redux: { fill: '#ffffff', stroke: '#28253d', text: '#28253d' },
    'redux-color': {
      fill: '#ffffff',
      stroke: 'conic-gradient(#c5b1ff 25%, #ff9a9a 0 50%, #ffb35a 0 75%, #00f0d0 0)',
      text: '#28253d'
    },
    'redux-dark': { fill: '#111113', stroke: '#c9c9cf', text: '#ffffff' },
    'redux-dark-color': {
      fill: '#111113',
      stroke: 'conic-gradient(#c5b1ff 25%, #ff9a9a 0 50%, #ffb35a 0 75%, #00f0d0 0)',
      text: '#ffffff'
    }
  };
  const looks = [
    { label: 'Classic', value: 'classic' },
    { label: 'Hand-drawn', value: 'handDrawn' },
    { label: 'Neo', value: 'neo' }
  ];
  const fonts = [
    { label: 'Default', value: null },
    { label: 'Recursive', value: 'Recursive Variable, sans-serif' },
    { label: 'Arial', value: 'Arial, sans-serif' },
    { label: 'Georgia', value: 'Georgia, serif' },
    { label: 'Courier', value: 'Courier New, monospace' }
  ];

  const config = $derived(documentConfig({ code: model.code, config: model.config }));
  const theme = $derived((config.theme as Theme | undefined) ?? 'default');
  const look = $derived((config.look as string | undefined) ?? 'classic');
  const font = $derived(
    ((config.themeVariables as Record<string, unknown> | undefined)?.fontFamily as
      string | undefined) ?? null
  );
  const dark = $derived(mode.current === 'dark');
  const shownAs = (name: Theme): Theme =>
    dark ? ((darkVariant(name) as Theme | undefined) ?? 'dark') : name;
  const change = (changes: { path: string[]; value: string | null }[]): void => {
    void model.editDocument(setDocumentConfig({ code: model.code, config: model.config }, changes));
  };
</script>

<div class="mb-3 flex items-center justify-between">
  <h2 class="canvas-title mb-0!">Diagram theme</h2>
  <button
    class={[
      'relative h-5 w-10 rounded-full',
      dark ? 'bg-[var(--canvas-teal)]' : 'bg-[var(--canvas-pill-hover)]'
    ]}
    role="switch"
    aria-checked={dark}
    aria-label="Dark appearance"
    title={dark ? 'Use the light appearance' : 'Use the dark appearance'}
    onclick={() => setMode(dark ? 'light' : 'dark')}>
    <span
      class={[
        'absolute top-0.5 left-0.5 grid size-4 place-items-center rounded-full bg-white text-[#28253d] transition-transform',
        dark && 'translate-x-5'
      ]}
      >{#if dark}<DarkIcon class="size-3" />{:else}<LightIcon class="size-3.5" />{/if}</span>
  </button>
</div>
<div class="grid grid-cols-5 justify-items-center gap-y-2">
  {#each MERMAID_THEMES as name (name)}
    {@const color = colors[shownAs(name)]}
    <button
      class="canvas-tile size-10"
      title={themeName(name)}
      aria-label={themeName(name)}
      aria-pressed={theme === name}
      onclick={() => change([{ path: ['theme'], value: name }])}>
      <span
        class="grid size-[21px] place-items-center rounded-[5px] border-2 border-transparent text-xs leading-none font-bold"
        style:background={`linear-gradient(${color.fill}, ${color.fill}) padding-box, ${color.stroke} border-box`}
        style:color={color.text}>A</span>
    </button>
  {/each}
</div>
{#if dark}
  <p class="mt-2 text-xs leading-4 text-[var(--canvas-soft-ink)]">
    In dark appearance a diagram uses the dark version of its theme.
  </p>
{/if}

{#if isVisualLayoutSupported(model.type)}
  <h2 class="canvas-title mt-6">Diagram style</h2>
  <div class="flex gap-2">
    {#each looks as option (option.value)}
      <button
        class="canvas-tile size-10"
        title={option.label}
        aria-label={option.label}
        aria-pressed={look === option.value}
        onclick={() =>
          change([{ path: ['look'], value: option.value === 'classic' ? null : option.value }])}>
        <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor">
          {#if option.value === 'classic'}
            <rect x="2.5" y="2.5" width="19" height="19" rx="3.5" stroke-width="1.25" />
          {:else if option.value === 'handDrawn'}
            <path
              d="M5.5 2.6c4-.8 9 .5 13.2-.2 2.2-.2 2.9 1 2.7 3-.4 4.5.6 8.6.1 13.1-.2 2.3-1.3 3.1-3.4 2.9-4.4-.5-8.6.6-12.7.1-2.3-.2-3-1.3-2.8-3.3.4-4.4-.6-8.7-.1-12.7.2-1.9 1-2.6 3-2.9z"
              stroke-width="1.75" />
            <path d="M4.3 3.6c5-1.3 10 .4 15.4-.6M20.3 4.5c1 5-.4 10 .7 14.6" stroke-width="1.25" />
          {:else}
            <rect x="3" y="3" width="18" height="18" rx="3.5" stroke-width="2.25" />
          {/if}
        </svg>
      </button>
    {/each}
  </div>
{/if}

<h2 class="canvas-title mt-6">Diagram font</h2>
<div class="flex justify-between">
  {#each fonts as option (option.label)}
    <button
      class="canvas-tile size-10 text-xl"
      style:font-family={option.value ?? '"Trebuchet MS", Verdana, Arial, sans-serif'}
      title={option.label}
      aria-label={option.label}
      aria-pressed={font === option.value}
      onclick={() =>
        change([
          { path: ['fontFamily'], value: option.value },
          { path: ['themeVariables', 'fontFamily'], value: option.value }
        ])}>Aa</button>
  {/each}
</div>
