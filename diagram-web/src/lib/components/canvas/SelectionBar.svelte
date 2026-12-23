<script lang="ts">
  /** What can be done with the selection apart from editing it: find it, focus it, line it up. */
  import { nodeText } from '$/visual/canvasGraph';
  import type { CanvasModel } from '$/visual/canvasModel.svelte';
  import type { Component } from 'svelte';
  import CommentIcon from '~icons/material-symbols/add-comment-outline-rounded';
  import AlignLeftIcon from '~icons/material-symbols/align-horizontal-left-rounded';
  import AlignRightIcon from '~icons/material-symbols/align-horizontal-right-rounded';
  import AlignBottomIcon from '~icons/material-symbols/align-vertical-bottom-rounded';
  import AlignTopIcon from '~icons/material-symbols/align-vertical-top-rounded';
  import CloseIcon from '~icons/material-symbols/close-rounded';
  import FitIcon from '~icons/material-symbols/center-focus-strong-outline-rounded';
  import DistributeXIcon from '~icons/material-symbols/horizontal-distribute-rounded';
  import RelatedIcon from '~icons/material-symbols/hub-outline';
  import BendIcon from '~icons/material-symbols/polyline-outline-rounded';
  import ResetIcon from '~icons/material-symbols/restart-alt-rounded';
  import PropertiesIcon from '~icons/material-symbols/tune-rounded';
  import DistributeYIcon from '~icons/material-symbols/vertical-distribute-rounded';

  let {
    editable,
    model,
    onComment
  }: {
    editable: boolean;
    model: CanvasModel;
    onComment?: (target?: string) => void;
  } = $props();

  const item = $derived(model.selection[0]);
  const name = $derived(
    item?.kind === 'node' && /^(flowchart|state)/.test(model.type)
      ? (nodeText(item.elements[0]) ?? item.label)
      : item?.label
  );
  const alignments: {
    icon: Component;
    label: string;
    mode: Parameters<CanvasModel['align']>[0];
  }[] = [
    { icon: AlignLeftIcon, label: 'Align left', mode: 'left' },
    { icon: AlignRightIcon, label: 'Align right', mode: 'right' },
    { icon: AlignTopIcon, label: 'Align top', mode: 'top' },
    { icon: AlignBottomIcon, label: 'Align bottom', mode: 'bottom' },
    { icon: DistributeXIcon, label: 'Align horizontal', mode: 'horizontal' },
    { icon: DistributeYIcon, label: 'Align vertical', mode: 'vertical' }
  ];
</script>

<div
  data-canvas-tools
  data-canvas-chrome
  class="canvas-bar pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-0.5 p-1 text-sm"
  role="toolbar"
  aria-label="Selection tools">
  <span class="max-w-40 truncate px-2 text-xs font-medium"
    >{model.selected.length > 1 ? `${model.nodeIds.length} nodes selected` : name}</span>
  <button
    class="canvas-button canvas-tip"
    data-tip="Fit selection"
    data-tip-side="top"
    aria-label="Fit selection"
    onclick={() => model.camera.fitSelection()}><FitIcon class="size-[18px]" /></button>
  <button
    class="canvas-button canvas-tip"
    data-tip="Show only related nodes"
    data-tip-side="top"
    aria-label="Related"
    aria-pressed={model.focusDepth > 0}
    onclick={() => model.focus(model.focusDepth === 1 ? 0 : 1)}
    ><RelatedIcon class="size-[18px]" /></button>
  {#if model.focusDepth}<button
      class="canvas-button text-xs"
      onclick={() => model.focus(model.focusDepth === 2 ? 1 : 2)}
      >{model.focusDepth === 2 ? '1 level' : '2 levels'}</button
    ><button class="canvas-button text-xs" onclick={() => model.focus(0)}>Show all</button>{/if}
  <button
    class="canvas-button canvas-tip"
    data-tip="Properties (F2)"
    data-tip-side="top"
    aria-label="Properties"
    aria-pressed={model.panel === 'properties'}
    onclick={() => {
      model.panel = model.panel === 'properties' ? null : 'properties';
    }}><PropertiesIcon class="size-[18px]" /></button>
  {#if onComment}<button
      class="canvas-button canvas-tip"
      data-tip="Comment"
      data-tip-side="top"
      aria-label="Comment"
      onclick={() => onComment?.(model.nodeIds[0])}><CommentIcon class="size-[18px]" /></button
    >{/if}
  {#if editable && model.selectedEdge}
    <button class="canvas-button text-xs" onclick={() => model.addEdgeBend()}
      ><BendIcon class="size-[18px]" />Add bend</button>
    <button class="canvas-button text-xs" onclick={() => model.resetEdgeRoute()}
      ><ResetIcon class="size-[18px]" />Reset line</button>
  {/if}
  {#if editable && model.nodeIds.length > 1 && !model.selectedEdge}
    <span class="mx-0.5 h-5 w-px bg-[var(--canvas-bar-border)]"></span>
    {#each alignments as { icon: Icon, label, mode } (mode)}
      <button
        class="canvas-button canvas-tip"
        data-tip={label}
        data-tip-side="top"
        aria-label={label}
        onclick={() => model.align(mode)}><Icon class="size-[18px]" /></button>
    {/each}
  {/if}
  <button
    class="canvas-button canvas-tip"
    data-tip="Clear selection (Esc)"
    data-tip-side="top"
    aria-label="Clear selection"
    onclick={() => model.select()}><CloseIcon class="size-[18px]" /></button>
</div>
