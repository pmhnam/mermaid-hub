<script lang="ts">
  import { SHAPE_ICON_BOX, SHAPE_ICONS, SOLID_SHAPES } from '$/visual/shapeIcons';

  let { class: className, shape }: { class?: string; shape: string } = $props();
</script>

<svg viewBox={SHAPE_ICON_BOX} class={className} aria-hidden="true">
  <path
    d={SHAPE_ICONS[shape] ?? SHAPE_ICONS.rect}
    fill={SOLID_SHAPES.has(shape) ? 'currentColor' : 'none'}
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round" />
</svg>
