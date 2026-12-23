<script lang="ts">
  /** Shows the code next to the canvas; diagrams can be built without it. */
  import { editorPanelOpen } from '$/util/editorPanel.svelte';
  import { diagramTypeName } from '$/util/diagramTypeName';
  import CodeIcon from '~icons/material-symbols/code-rounded';

  let { type }: { type?: string } = $props();
  const name = $derived(diagramTypeName(type));
</script>

<!-- The code has its own button to hide it. -->
{#if !editorPanelOpen.value}
  <button
    data-canvas-chrome
    class="canvas-pill h-[2.6875rem] rounded-lg"
    aria-expanded="false"
    aria-label="Show code"
    title="Show code"
    onclick={() => (editorPanelOpen.value = true)}>
    <CodeIcon class="size-5" />
    <span class="hidden text-sm font-medium @min-[40rem]:inline">Show code</span>
    {#if name}
      <span class="hidden h-6 w-px bg-[var(--canvas-pill-active)] @min-[48rem]:inline"></span>
      <span class="hidden font-medium text-[var(--canvas-teal)] @min-[48rem]:inline">{name}</span>
    {/if}
  </button>
{/if}
