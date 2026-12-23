<script lang="ts">
  /** Stands for "no color of its own". */
  let { class: className = 'size-6' }: { class?: string } = $props();
</script>

<svg
  viewBox="0 0 24 24"
  class={className}
  fill="none"
  stroke="var(--canvas-teal)"
  aria-hidden="true">
  <circle cx="12" cy="12" r="11.25" stroke-width="1.25" />
  <path d="M4.5 19.5l15-15" stroke-width="1.25" />
</svg>
