<script lang="ts">
  import { DASHED_ICONS, SNIPPET_ICONS } from '$/snippets/icons';
  import { SHAPE_ICON_BOX } from '$/visual/shapeIcons';
  import ShapeIcon from './canvas/ShapeIcon.svelte';

  let { class: className, icon }: { class?: string; icon: string } = $props();

  const drawing = $derived(SNIPPET_ICONS[icon]);
</script>

{#if drawing}
  <svg viewBox={SHAPE_ICON_BOX} class={className} aria-hidden="true">
    <path
      d={drawing}
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-dasharray={DASHED_ICONS.has(icon) ? '3 3' : undefined} />
  </svg>
{:else}
  <ShapeIcon shape={icon} class={className} />
{/if}
