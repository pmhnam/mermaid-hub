<script lang="ts">
  /** Shows or hides the code next to the canvas; diagrams can be built without it. */
  import { editorPanelOpen } from '$/util/editorPanel.svelte';
  import { diagramTypeName } from '$/util/diagramTypeName';
  import CodeIcon from '~icons/material-symbols/code-rounded';

  let { type }: { type?: string } = $props();
  const name = $derived(diagramTypeName(type));
</script>

<button
  data-canvas-chrome
  class="canvas-bar canvas-button h-[2.6875rem] rounded-xl px-3"
  aria-expanded={editorPanelOpen.value}
  aria-label={editorPanelOpen.value ? 'Hide code' : 'Edit code'}
  title={editorPanelOpen.value ? 'Hide code' : 'Edit code'}
  onclick={() => (editorPanelOpen.value = !editorPanelOpen.value)}>
  <CodeIcon class="size-5" />
  <span class="hidden font-medium @min-[40rem]:inline"
    >{editorPanelOpen.value ? 'Hide code' : 'Edit code'}</span>
  {#if name && !editorPanelOpen.value}
    <span class="hidden border-l border-[var(--canvas-bar-border)] pl-2 text-xs @min-[48rem]:inline"
      >{name}</span>
  {/if}
</button>
