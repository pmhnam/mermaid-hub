<script lang="ts">
  /** Theme, layout, direction and placement of the whole diagram, above the canvas. */
  import * as Popover from '$/components/ui/popover';
  import type { CanvasModel, FlowDirection } from '$/visual/canvasModel.svelte';
  import { emptyVisualLayout, isVisualLayoutSupported } from '$/visual/layout';
  import type { Component } from 'svelte';
  import DownIcon from '~icons/material-symbols/arrow-downward-rounded';
  import LeftIcon from '~icons/material-symbols/arrow-back-rounded';
  import RightIcon from '~icons/material-symbols/arrow-forward-rounded';
  import UpIcon from '~icons/material-symbols/arrow-upward-rounded';
  import CheckIcon from '~icons/material-symbols/check-rounded';
  import AutoIcon from '~icons/material-symbols/auto-awesome-outline-rounded';
  import ManualIcon from '~icons/material-symbols/drag-pan-rounded';
  import LayoutToolbar from '../LayoutToolbar.svelte';
  import ThemePanel from './ThemePanel.svelte';

  let { model }: { model: CanvasModel } = $props();

  const directions: { icon: Component; label: string; value: FlowDirection }[] = [
    { icon: DownIcon, label: 'Top to bottom', value: 'TB' },
    { icon: UpIcon, label: 'Bottom to top', value: 'BT' },
    { icon: RightIcon, label: 'Left to right', value: 'LR' },
    { icon: LeftIcon, label: 'Right to left', value: 'RL' }
  ];
  const current = $derived(
    directions.find((option) => option.value === model.direction?.value) ?? directions[0]
  );
  const movable = $derived(isVisualLayoutSupported(model.type));
  const manual = $derived(model.layout.mode === 'manual');

  const setPlacement = (next: 'auto' | 'manual'): void => {
    if (next === (manual ? 'manual' : 'auto')) return;
    model.commitLayout(
      next === 'manual'
        ? { ...model.layout, mode: 'manual' }
        : emptyVisualLayout(model.layout.engine)
    );
  };
  // In full screen only the full-screen element and what is inside it is shown.
  const portalTo = (): Element => document.fullscreenElement ?? document.body;
</script>

<div
  data-canvas-chrome
  data-testid="preview-toolbar"
  class="flex min-h-[2.6875rem] max-w-full items-center gap-1.5"
  role="group"
  aria-label="Diagram appearance">
  <Popover.Root>
    <Popover.Trigger
      class="canvas-bar canvas-button px-2.5"
      aria-label="Choose theme"
      title="Theme">
      <span class="theme-ring size-4 rounded-full"></span>
      <span class="hidden @min-[56rem]:inline">Theme</span>
    </Popover.Trigger>
    <Popover.Content
      align="end"
      portalProps={{ to: portalTo() }}
      class="canvas-panel max-h-[80vh] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto p-3">
      <ThemePanel {model} />
    </Popover.Content>
  </Popover.Root>

  <LayoutToolbar
    pill
    code={model.code}
    config={model.config}
    diagramType={model.type}
    onChange={(engine) => void model.changeEngine(engine)} />

  {#if model.direction}
    {@const CurrentIcon = current.icon}
    <Popover.Root>
      <Popover.Trigger
        class="canvas-bar canvas-button px-2.5"
        aria-label="Choose direction"
        title="Direction">
        <CurrentIcon class="size-[18px]" />
        <span class="hidden @min-[56rem]:inline">{current.label}</span>
      </Popover.Trigger>
      <Popover.Content align="end" portalProps={{ to: portalTo() }} class="canvas-panel w-48 p-1">
        {#each directions as option (option.value)}
          {@const Icon = option.icon}
          <Popover.Close
            class="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted"
            aria-pressed={option.value === model.direction.value}
            onclick={() => {
              if (option.value !== model.direction?.value) model.direction?.set(option.value);
            }}
            ><Icon class="size-[18px]" /><span class="flex-1">{option.label}</span
            >{#if option.value === model.direction.value}<CheckIcon class="size-4" />{/if}
          </Popover.Close>
        {/each}
      </Popover.Content>
    </Popover.Root>
  {/if}

  {#if movable}
    <Popover.Root>
      <Popover.Trigger
        class="canvas-bar canvas-button px-2.5"
        aria-label="Choose placement"
        title="Placement">
        {#if manual}<ManualIcon class="size-[18px]" />{:else}<AutoIcon class="size-[18px]" />{/if}
        <span class="hidden @min-[56rem]:inline">{manual ? 'Manual' : 'Auto'}</span>
      </Popover.Trigger>
      <Popover.Content align="end" portalProps={{ to: portalTo() }} class="canvas-panel w-64 p-1">
        {#each [{ description: 'Nodes are arranged automatically as you add them.', icon: AutoIcon, label: 'Auto', value: 'auto' }, { description: 'Nodes stay where you put them. Going back to Auto resets their positions.', icon: ManualIcon, label: 'Manual', value: 'manual' }] as option (option.value)}
          {@const Icon = option.icon}
          <Popover.Close
            class="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted"
            aria-pressed={manual === (option.value === 'manual')}
            onclick={() => setPlacement(option.value as 'auto' | 'manual')}
            ><Icon class="mt-0.5 size-[18px] shrink-0" />
            <span class="flex-1"
              >{option.label}<span class="mt-0.5 block text-[11px] leading-4 text-muted-foreground"
                >{option.description}</span
              ></span
            >{#if manual === (option.value === 'manual')}<CheckIcon class="size-4" />{/if}
          </Popover.Close>
        {/each}
      </Popover.Content>
    </Popover.Root>
  {/if}
</div>

<style>
  .theme-ring {
    background: conic-gradient(#ff5c8a, #ffb84d, #5ad19a, #4aa8ff, #9b7bff, #ff5c8a);
    mask: radial-gradient(circle, transparent 38%, #000 42%);
  }
</style>
