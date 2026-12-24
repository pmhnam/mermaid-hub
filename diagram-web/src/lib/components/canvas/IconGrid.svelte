<script lang="ts">
  import { COMMON_ICONS, loadAllIcons, searchIcons, type CatalogIcon } from '$/visual/iconCatalog';
  import { onMount } from 'svelte';
  import ClearIcon from '~icons/material-symbols/close-rounded';

  let {
    ongrab,
    onpick
  }: {
    ongrab?: (event: PointerEvent, icon: CatalogIcon) => void;
    onpick: (icon: CatalogIcon) => void;
  } = $props();

  const LIMIT = 120;
  let query = $state('');
  let all = $state.raw<CatalogIcon[]>();
  let failed = $state(false);

  onMount(() => void import('$/components/FontAwesomeCSS.svelte'));

  $effect(() => {
    if (!query.trim() || all) return;
    loadAllIcons().then(
      (icons) => {
        all = icons;
      },
      () => {
        failed = true;
      }
    );
  });
  const shown = $derived(
    query.trim() ? searchIcons(all ?? COMMON_ICONS, query, LIMIT) : COMMON_ICONS
  );
</script>

<h2 class="mb-4 text-center text-lg font-semibold">Choose an icon…</h2>
<label
  class="mb-3 flex h-10 shrink-0 items-center gap-2 rounded-md border border-[var(--canvas-soft-ink)] px-3 focus-within:border-2 focus-within:border-[var(--canvas-teal)] focus-within:px-[11px]">
  <!-- svelte-ignore a11y_autofocus -->
  <input
    bind:value={query}
    class="w-full min-w-0 bg-transparent text-base outline-none placeholder:text-[var(--canvas-soft-ink)]"
    placeholder="Search icons"
    aria-label="Search icons"
    autocomplete="off"
    autofocus
    spellcheck="false" />
  {#if query}
    <button
      type="button"
      class="shrink-0"
      title="Clear"
      aria-label="Clear the search"
      onclick={() => (query = '')}><ClearIcon class="size-5" /></button>
  {/if}
</label>
<div class="thin-scroll -mr-2 min-h-0 flex-1 overflow-y-auto pr-2">
  <div class="grid grid-cols-5">
    {#each shown as icon (icon.code)}
      <button
        class={[
          'canvas-tile h-16 text-[2.25rem] text-[var(--canvas-soft-ink)]',
          ongrab && 'cursor-grab touch-none'
        ]}
        title={icon.label}
        aria-label={icon.label}
        onpointerdown={(event) => ongrab?.(event, icon)}
        onclick={() => onpick(icon)}><i class={icon.className} aria-hidden="true"></i></button>
    {/each}
  </div>
  {#if !shown.length}
    <p class="p-3 text-center text-sm text-[var(--canvas-soft-ink)]" role="status">
      {failed ? 'The full icon list could not be loaded.' : 'No icons match this search.'}
    </p>
  {:else if shown.length === LIMIT}
    <p class="p-2 text-center text-xs text-[var(--canvas-soft-ink)]">
      Refine the search to see more.
    </p>
  {/if}
</div>
