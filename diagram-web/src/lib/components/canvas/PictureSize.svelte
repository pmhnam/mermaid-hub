<script lang="ts">
  let { onpick, value }: { onpick: (height: number) => void; value?: number } = $props();

  const sizes = [
    { label: 'Small', value: 80 },
    { label: 'Medium', value: 160 },
    { label: 'Large', value: 280 }
  ];
</script>

<h2 class="canvas-title">Picture size</h2>
<div class="grid grid-cols-3 gap-2">
  {#each sizes as size (size.value)}
    <button
      class="canvas-tile h-9 text-sm font-medium"
      aria-pressed={value === size.value}
      onclick={() => onpick(size.value)}>{size.label}</button>
  {/each}
</div>
<label class="mt-3 flex items-center justify-between gap-3 text-sm"
  >Height
  <input
    type="number"
    min="16"
    max="2000"
    class="h-9 w-24 rounded-md border border-[var(--canvas-soft-ink)] bg-transparent px-2"
    {value}
    onchange={(event) => {
      const height = event.currentTarget.valueAsNumber;
      if (Number.isFinite(height)) onpick(height);
    }} /></label>
