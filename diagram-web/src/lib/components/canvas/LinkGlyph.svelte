<script lang="ts">
  /** How a line looks: its ends or its stroke. */
  import type { LinkDrawing } from '$/visual/edit/types';

  let { drawing }: { drawing: LinkDrawing } = $props();

  const [end, both] = $derived(drawing.split('-'));
  const headed = $derived(end === 'arrow' || end === 'circle' || end === 'cross');
</script>

{#snippet head()}
  {#if end === 'arrow'}<path d="M36 7.5l9 4.5-9 4.5z" fill="currentColor" stroke="none" />
  {:else if end === 'circle'}<circle cx="41" cy="12" r="4" fill="currentColor" stroke="none" />
  {:else if end === 'cross'}<path d="M37 8l8 8M45 8l-8 8" stroke-width="2" />{/if}
{/snippet}

<svg viewBox="0 0 48 24" class="h-6 w-12" fill="none" stroke="currentColor" aria-hidden="true">
  <path
    d={`M${both ? 8 : 4} 12H${headed ? 40 : 44}`}
    stroke-width={drawing === 'thick' ? 3.5 : 1.75}
    stroke-dasharray={drawing === 'dotted' ? '2 2.5' : undefined} />
  {@render head()}
  {#if both}<g transform="matrix(-1 0 0 1 48 0)">{@render head()}</g>{/if}
</svg>
