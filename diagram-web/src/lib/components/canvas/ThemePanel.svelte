<script lang="ts">
  import { MERMAID_THEMES } from '$/constants';
  import { darkVariant } from '$/util/diagramAppearance';
  import type { CanvasModel } from '$/visual/canvasModel.svelte';
  import { documentConfig, setDocumentConfig } from '$/visual/documentEdits';
  import { isVisualLayoutSupported } from '$/visual/layout';
  import { mode, setMode } from 'mode-watcher';
  import LightIcon from '~icons/material-symbols/light-mode-outline-rounded';
  import DarkIcon from '~icons/material-symbols/dark-mode-outline-rounded';

  let { model }: { model: CanvasModel } = $props();

  type Theme = (typeof MERMAID_THEMES)[number];
  /** Node fill, border, text and group color of each theme. */
  const colors: Record<Theme, { fill: string; page: string; stroke: string; text: string }> = {
    dark: { fill: '#1f2020', page: '#474949', stroke: '#cccccc', text: '#cccccc' },
    default: { fill: '#ececff', page: '#ffffde', stroke: '#9370db', text: '#333333' },
    forest: { fill: '#cde498', page: '#cdffb2', stroke: '#13540c', text: '#000000' },
    neo: { fill: '#ffffff', page: '#ffffff', stroke: '#000000', text: '#333333' },
    'neo-dark': { fill: '#2a2020', page: '#201f1f', stroke: '#cccccc', text: '#e0dfdf' },
    neutral: { fill: '#eeeeee', page: '#fcfcfc', stroke: '#999999', text: '#000000' },
    redux: { fill: '#ffffff', page: '#f9f9fb', stroke: '#28253d', text: '#28253d' },
    'redux-color': { fill: '#ffffff', page: '#e8f0ff', stroke: '#7c5cff', text: '#28253d' },
    'redux-dark': { fill: '#111113', page: '#1e1a2e', stroke: '#ffffff', text: '#e0dfdf' },
    'redux-dark-color': { fill: '#111113', page: '#1e1a2e', stroke: '#a78bfa', text: '#e0dfdf' }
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
  const shownAs = (name: Theme): Theme =>
    mode.current === 'dark' ? ((darkVariant(name) as Theme | undefined) ?? 'dark') : name;
  const labelOf = (name: string): string =>
    name
      .split('-')
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join(' ');

  const change = (changes: { path: string[]; value: string | null }[]): void => {
    void model.editDocument(setDocumentConfig({ code: model.code, config: model.config }, changes));
  };
</script>

<div class="mb-2 flex items-center justify-between">
  <h2 class="text-xs font-semibold">Theme</h2>
  <div class="flex rounded-lg border p-0.5" role="group" aria-label="Appearance of the app">
    {#each [{ Icon: LightIcon, value: 'light' }, { Icon: DarkIcon, value: 'dark' }] as { Icon, value } (value)}
      <button
        class={[
          'grid size-6 place-items-center rounded-md',
          mode.current === value ? 'bg-[var(--canvas-bar-active)]' : 'hover:bg-muted'
        ]}
        title={value === 'light' ? 'Light appearance' : 'Dark appearance'}
        aria-label={value === 'light' ? 'Light appearance' : 'Dark appearance'}
        aria-pressed={mode.current === value}
        onclick={() => setMode(value as 'dark' | 'light')}><Icon class="size-4" /></button>
    {/each}
  </div>
</div>
<div class="grid grid-cols-5 gap-1.5">
  {#each MERMAID_THEMES as name (name)}
    {@const color = colors[shownAs(name)]}
    <button
      class="canvas-tile gap-1 p-1"
      title={labelOf(name)}
      aria-label={labelOf(name)}
      aria-pressed={theme === name}
      onclick={() => change([{ path: ['theme'], value: name }])}>
      <span
        class="grid h-9 w-full place-items-center rounded-md border"
        style:background-color={color.page}>
        <span
          class="grid size-6 place-items-center rounded border-2 text-xs font-bold"
          style:background-color={color.fill}
          style:border-color={color.stroke}
          style:color={color.text}>A</span>
      </span>
      <span class="w-full truncate text-center text-[10px] leading-3">{labelOf(name)}</span>
    </button>
  {/each}
</div>
{#if mode.current === 'dark'}
  <p class="mt-1.5 text-[11px] leading-4 text-muted-foreground">
    In dark appearance a diagram uses the dark version of its theme.
  </p>
{/if}

{#if isVisualLayoutSupported(model.type)}
  <h2 class="mt-3 mb-1.5 text-xs font-semibold">Diagram style</h2>
  <div class="grid grid-cols-3 gap-1.5">
    {#each looks as option (option.value)}
      <button
        class="canvas-tile gap-1 px-1 py-2 text-[11px]"
        aria-pressed={look === option.value}
        onclick={() =>
          change([{ path: ['look'], value: option.value === 'classic' ? null : option.value }])}>
        <svg viewBox="0 0 48 24" class="h-6 w-12" fill="none" stroke="currentColor">
          {#if option.value === 'classic'}
            <rect x="6" y="4" width="36" height="16" stroke-width="1.5" />
          {:else if option.value === 'handDrawn'}
            <path
              d="M5 5.2C16 3.6 32 5.6 43 4.4 42 10 43.4 15 42.4 20 30 18.8 17 21 6 19.6 6.8 14 4.8 9 6.2 3.8"
              stroke-width="1.3" />
            <path
              d="M6.4 4C18 5.4 30 3.4 42 5M42.6 4c-.8 6 .8 11-.4 16.4M43 19.4C31 20.8 18 18.6 5.4 20.4"
              stroke-width="1" />
          {:else}
            <rect x="6" y="4" width="36" height="16" rx="4" stroke-width="2.2" />
          {/if}
        </svg>
        {option.label}
      </button>
    {/each}
  </div>
{/if}

<h2 class="mt-3 mb-1.5 text-xs font-semibold">Font</h2>
<div class="flex flex-wrap gap-1.5">
  {#each fonts as option (option.label)}
    <button
      class="canvas-tile border-border px-2 py-1 text-xs"
      style:font-family={option.value ?? undefined}
      aria-pressed={font === option.value}
      onclick={() =>
        change([
          { path: ['fontFamily'], value: option.value },
          { path: ['themeVariables', 'fontFamily'], value: option.value }
        ])}>{option.label}</button>
  {/each}
</div>
