<script lang="ts">
  import { COMMON_ICONS, loadAllIcons, searchIcons, type CatalogIcon } from '$/visual/iconCatalog';
  import FontAwesomeCSS from '$/components/FontAwesomeCSS.svelte';
  import SearchIcon from '~icons/material-symbols/search';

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

<FontAwesomeCSS />
<label class="mb-2 flex items-center gap-2 rounded-lg border bg-background px-2">
  <SearchIcon class="size-4 shrink-0 text-muted-foreground" />
  <input
    bind:value={query}
    class="h-8 w-full min-w-0 bg-transparent text-sm outline-none"
    placeholder="Search icons…"
    aria-label="Search icons" />
</label>
<div class="grid grid-cols-6 gap-0.5">
  {#each shown as icon (icon.code)}
    <button
      class={['canvas-tile h-10 text-lg', ongrab && 'cursor-grab touch-none']}
      title={icon.label}
      aria-label={icon.label}
      onpointerdown={(event) => ongrab?.(event, icon)}
      onclick={() => onpick(icon)}><i class={icon.className} aria-hidden="true"></i></button>
  {/each}
</div>
{#if !shown.length}
  <p class="p-3 text-center text-xs text-muted-foreground" role="status">
    {failed ? 'The full icon list could not be loaded.' : 'No icons match this search.'}
  </p>
{:else if shown.length === LIMIT}
  <p class="p-2 text-center text-xs text-muted-foreground">Refine the search to see more.</p>
{/if}
