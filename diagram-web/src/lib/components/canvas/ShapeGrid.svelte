<script lang="ts">
  import { ALL_SHAPES, SHAPE_CATEGORIES } from '$/visual/edit/shapes';
  import ShapeIcon from './ShapeIcon.svelte';

  let {
    onpick,
    ongrab,
    value
  }: {
    /** Pressing a shape can also start dragging it onto the canvas. */
    ongrab?: (event: PointerEvent, shape: string) => void;
    onpick: (shape: string) => void;
    /** The current shape, when changing the shape of a node. */
    value?: string;
  } = $props();
</script>

{#each SHAPE_CATEGORIES as category (category)}
  <h3 class="canvas-title mx-1 mt-6 first:mt-0">{category}</h3>
  <div class="grid grid-cols-6">
    {#each ALL_SHAPES.filter((shape) => shape.category === category) as shape (shape.id)}
      <button
        class={['canvas-tile h-10', ongrab && 'cursor-grab touch-none']}
        title={shape.label}
        aria-label={shape.label}
        aria-pressed={value === undefined ? undefined : value === shape.id}
        onpointerdown={(event) => ongrab?.(event, shape.id)}
        onclick={() => onpick(shape.id)}
        ><ShapeIcon shape={shape.id} class="h-[23px] w-[31px]" /></button>
    {/each}
  </div>
{/each}
