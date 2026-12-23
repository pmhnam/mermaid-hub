<script lang="ts">
  import { buttonVariants } from '$/components/ui/button';
  import * as Popover from '$/components/ui/popover';
  import {
    isVisualLayoutSupported,
    layoutEngineFromDocument,
    type LayoutEngine
  } from '$/visual/layout';
  import { cn } from '$lib/utils';
  import type { Component } from 'svelte';
  import AccountTreeIcon from '~icons/material-symbols/account-tree-outline-rounded';
  import HierarchyIcon from '~icons/mdi/family-tree';
  import BranchIcon from '~icons/mdi/source-branch';
  import KeyboardArrowDownIcon from '~icons/material-symbols/keyboard-arrow-down-rounded';

  let {
    config,
    code,
    diagramType,
    compact = false,
    disabled = false,
    onChange,
    pill = false
  }: {
    config: string;
    code: string;
    diagramType?: string;
    compact?: boolean;
    disabled?: boolean;
    onChange: (engine: LayoutEngine) => void;
    /** Drawn as one of the pills above the canvas. */
    pill?: boolean;
  } = $props();

  const engines: { description: string; engine: LayoutEngine; Icon: Component; label: string }[] = [
    {
      description: 'Arranges nodes in ordered levels following their hierarchy.',
      engine: 'dagre',
      Icon: HierarchyIcon,
      label: 'Hierarchical'
    },
    {
      description: 'Rearranges nodes based on their context to keep the diagram organized.',
      engine: 'elk',
      Icon: BranchIcon,
      label: 'Adaptive'
    }
  ];
  const selected = $derived(layoutEngineFromDocument(code, config));
  const unsupported = $derived(diagramType !== undefined && !isVisualLayoutSupported(diagramType));

  const choose = (engine: LayoutEngine): void => {
    if (disabled || unsupported || engine === selected) return;
    const unhandled = window.dispatchEvent(
      new CustomEvent('mermaid-change-layout', { cancelable: true, detail: engine })
    );
    if (unhandled) onChange(engine);
  };
</script>

<Popover.Root>
  <Popover.Trigger
    disabled={disabled || unsupported}
    aria-label="Choose layout"
    title={unsupported
      ? 'Layout is managed by this diagram type'
      : disabled
        ? 'Layout is read-only'
        : 'Choose automatic layout'}
    class={pill
      ? 'canvas-pill'
      : cn(
          buttonVariants({ variant: 'outline', size: 'sm' }),
          'gap-1.5 bg-background px-2 shadow-sm',
          compact ? 'h-10' : 'h-8'
        )}>
    {#if !pill}<AccountTreeIcon />{/if}
    <span class={pill ? 'hidden @min-[50rem]:inline' : compact ? 'hidden sm:inline' : undefined}
      >{selected === 'elk' ? 'Adaptive' : 'Hierarchical'}</span>
    {#if pill && selected === 'elk'}<BranchIcon class="size-[18px]" />
    {:else if pill}<HierarchyIcon class="size-[18px]" />{:else}<KeyboardArrowDownIcon
        class="size-4" />{/if}
  </Popover.Trigger>
  <Popover.Content
    side={pill ? 'bottom' : 'top'}
    align={pill ? 'end' : 'start'}
    sideOffset={8}
    class="canvas-panel w-[17.5rem] max-w-[calc(100vw-2rem)] space-y-2 p-4">
    <h2 class="canvas-title">Layout</h2>
    {#each engines as { description, engine, Icon, label } (engine)}
      <Popover.Close
        disabled={disabled || unsupported}
        aria-pressed={selected === engine}
        class="canvas-option"
        onclick={() => choose(engine)}
        >{label}<Icon class="size-5" /><small>{description}</small></Popover.Close>
    {/each}
    <p class="px-3 pt-1 text-xs text-[var(--canvas-soft-ink)]">
      Switching the layout resets nodes you moved.
    </p>
  </Popover.Content>
</Popover.Root>
