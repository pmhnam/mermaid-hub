<script lang="ts">
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import { Button } from '$lib/components/ui/button';
  import * as Popover from '$lib/components/ui/popover';
  import DiagramThumbnail from '$lib/product/DiagramThumbnail.svelte';
  import { folderPath } from '$lib/product/tree';
  import type { Diagram } from '$lib/product/types';
  import {
    dashboardView,
    isFavorite,
    toggleFavorite,
    useWorkspace
  } from '$lib/product/workspace.svelte';
  import { diagramTypeNameOf } from '$lib/util/diagramTypeName';
  import { timeAgo } from '$lib/util/timeAgo';
  import { onMount } from 'svelte';
  import AddIcon from '~icons/material-symbols/add-rounded';
  import ChevronIcon from '~icons/material-symbols/chevron-right-rounded';
  import NewFolderIcon from '~icons/material-symbols/create-new-folder-outline-rounded';
  import FavoriteIcon from '~icons/material-symbols/favorite-outline-rounded';
  import FavoriteFilledIcon from '~icons/material-symbols/favorite-rounded';
  import FolderIcon from '~icons/material-symbols/folder-outline-rounded';
  import GridIcon from '~icons/material-symbols/grid-view-outline-rounded';
  import MoreIcon from '~icons/material-symbols/more-horiz';
  import SearchIcon from '~icons/material-symbols/search-rounded';
  import ListIcon from '~icons/material-symbols/view-list-outline-rounded';

  let { params }: { params: { workspaceId: string } } = $props();

  const workspace = useWorkspace();
  const home = $derived(`${base}/workspace/${params.workspaceId}`);
  const favoritesOnly = $derived(page.url.searchParams.get('view') === 'favorites');
  const folderId = $derived(page.url.searchParams.get('folder'));
  const path = $derived(folderPath(workspace.tree?.folders ?? [], folderId));

  let query = $state('');
  let type = $state('');
  let sort = $state<'edited' | 'name'>('edited');
  let searchInput: HTMLInputElement | undefined = $state();
  let openMenu = $state<string | null>(null);

  // Diagrams may have been changed in the editor since the list was loaded.
  onMount(() => void workspace.reload());

  const typed = $derived(
    (workspace.tree?.diagrams ?? []).map((diagram) => ({
      diagram,
      type: diagramTypeNameOf(diagram.currentContent) ?? 'Empty'
    }))
  );
  const types = $derived([...new Set(typed.map((item) => item.type))].sort());
  const needle = $derived(query.trim().toLowerCase());
  // Searching looks in every folder, browsing shows one at a time.
  const everywhere = $derived(Boolean(needle) || Boolean(type) || favoritesOnly);
  const folders = $derived(
    (workspace.tree?.folders ?? [])
      .filter((folder) =>
        needle
          ? folder.name.toLowerCase().includes(needle)
          : !everywhere && folder.parentId === (path.at(-1)?.id ?? null)
      )
      .toSorted((a, b) => a.name.localeCompare(b.name))
  );
  const diagrams = $derived(
    typed
      .filter(
        (item) =>
          (!favoritesOnly || isFavorite(item.diagram.id)) &&
          (!type || item.type === type) &&
          (needle
            ? `${item.diagram.title} ${item.type}`.toLowerCase().includes(needle)
            : everywhere || !path.length || item.diagram.folderId === path.at(-1)?.id)
      )
      .toSorted((a, b) =>
        sort === 'name'
          ? a.diagram.title.localeCompare(b.diagram.title)
          : b.diagram.updatedAt.localeCompare(a.diagram.updatedAt)
      )
  );
  const countIn = (id: string): number =>
    workspace.tree?.diagrams.filter((diagram) => diagram.folderId === id).length ?? 0;
</script>

<svelte:window
  onkeydown={(event) => {
    const target = event.target instanceof Element ? event.target : undefined;
    if (
      event.key !== '/' ||
      event.metaKey ||
      event.ctrlKey ||
      target?.closest('input, textarea, select, [role="dialog"]')
    )
      return;
    event.preventDefault();
    searchInput?.focus();
  }} />

{#snippet favorite(diagram: Diagram)}
  {@const marked = isFavorite(diagram.id)}
  <button
    class={[
      'grid size-8 place-items-center rounded-lg hover:bg-muted',
      marked ? 'text-rose-600' : 'text-muted-foreground'
    ]}
    title={marked ? 'Remove from favorites' : 'Add to favorites'}
    aria-label={`${marked ? 'Remove from' : 'Add to'} favorites: ${diagram.title}`}
    aria-pressed={marked}
    onclick={() => toggleFavorite(diagram.id)}>
    {#if marked}<FavoriteFilledIcon class="size-[18px]" />{:else}<FavoriteIcon
        class="size-[18px]" />{/if}
  </button>
{/snippet}

{#snippet menu(diagram: Diagram)}
  <Popover.Root
    bind:open={() => openMenu === diagram.id, (open) => (openMenu = open ? diagram.id : null)}>
    <Popover.Trigger
      class="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
      aria-label={`More options for ${diagram.title}`}><MoreIcon class="size-5" /></Popover.Trigger>
    <Popover.Content align="end" class="w-44 p-1">
      {#each [{ label: 'Rename or move', run: () => workspace.manage('diagram', diagram.id) }, { label: 'Duplicate', run: () => void workspace.duplicate(diagram) }, { label: 'Delete', run: () => void workspace.remove('diagram', diagram.id) }] as item (item.label)}
        <button
          class={[
            'block w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted',
            item.label === 'Delete' && 'text-destructive'
          ]}
          onclick={() => {
            openMenu = null;
            item.run();
          }}>{item.label}</button>
      {/each}
    </Popover.Content>
  </Popover.Root>
{/snippet}

<div class="h-full overflow-y-auto [container-type:inline-size]">
  <div class="mx-auto max-w-[90rem] px-4 py-5 @min-[48rem]:px-8 @min-[48rem]:py-7">
    <div class="flex flex-wrap items-center gap-3">
      <nav class="flex min-w-0 flex-1 items-center gap-1 text-lg" aria-label="Folder path">
        {#if path.length || favoritesOnly}
          <a class="shrink-0 text-muted-foreground hover:text-foreground" href={home}
            >All diagrams</a>
          {#each path as folder, index (folder.id)}
            <ChevronIcon class="size-5 shrink-0 text-muted-foreground" />
            {#if index === path.length - 1}
              <h1 class="truncate font-semibold">{folder.name}</h1>
            {:else}
              <a
                class="truncate text-muted-foreground hover:text-foreground"
                href={`${home}?folder=${folder.id}`}>{folder.name}</a>
            {/if}
          {/each}
          {#if favoritesOnly}
            <ChevronIcon class="size-5 shrink-0 text-muted-foreground" />
            <h1 class="font-semibold">Favorites</h1>
          {/if}
        {:else}
          <h1 class="font-semibold">All diagrams</h1>
        {/if}
      </nav>
      <Button variant="outline" onclick={() => workspace.create('folder', path.at(-1)?.id)}
        ><NewFolderIcon /><span class="hidden @min-[40rem]:inline">New folder</span></Button>
      <Button
        class="bg-foreground text-background hover:bg-foreground/85"
        onclick={() => workspace.create('diagram', path.at(-1)?.id)}><AddIcon />New diagram</Button>
    </div>

    <div class="mt-4 flex flex-wrap items-center gap-2">
      <label
        class="flex h-9 min-w-48 flex-1 items-center gap-2 rounded-lg border bg-card px-2.5 text-sm focus-within:border-[var(--canvas-select)] @min-[48rem]:max-w-sm">
        <SearchIcon class="size-[18px] shrink-0 text-muted-foreground" />
        <input
          bind:this={searchInput}
          bind:value={query}
          type="search"
          class="min-w-0 flex-1 bg-transparent outline-none"
          placeholder="Search diagrams"
          aria-label="Search diagrams" />
        <kbd class="rounded border px-1.5 text-[11px] text-muted-foreground">/</kbd>
      </label>
      <select
        class="h-9 rounded-lg border bg-card px-2 text-sm"
        aria-label="Diagram type"
        bind:value={type}>
        <option value="">All types</option>
        {#each types as name (name)}<option value={name}>{name}</option>{/each}
      </select>
      <select
        class="h-9 rounded-lg border bg-card px-2 text-sm"
        aria-label="Sort"
        bind:value={sort}>
        <option value="edited">Last edited</option>
        <option value="name">Name</option>
      </select>
      <div class="ml-auto flex rounded-lg border bg-card p-0.5" role="group" aria-label="View">
        {#each [{ Icon: GridIcon, value: 'grid' }, { Icon: ListIcon, value: 'list' }] as { Icon, value } (value)}
          <button
            class={[
              'grid size-7 place-items-center rounded-md',
              dashboardView.value === value ? 'bg-[var(--canvas-bar-active)]' : 'hover:bg-muted'
            ]}
            title={value === 'grid' ? 'Grid' : 'List'}
            aria-label={value === 'grid' ? 'Grid' : 'List'}
            aria-pressed={dashboardView.value === value}
            onclick={() => (dashboardView.value = value as 'grid' | 'list')}
            ><Icon class="size-[18px]" /></button>
        {/each}
      </div>
    </div>

    {#if folders.length}
      <h2 class="mt-6 mb-2 text-xs font-medium text-muted-foreground">Folders</h2>
      <ul class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
        {#each folders as folder (folder.id)}
          <li>
            <a
              class="flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 hover:border-[var(--canvas-select)]"
              href={`${home}?folder=${folder.id}`}
              onclick={() => (query = '')}>
              <FolderIcon class="size-5 shrink-0 text-muted-foreground" />
              <span class="min-w-0 flex-1 truncate text-sm font-medium">{folder.name}</span>
              <span class="text-xs text-muted-foreground">{countIn(folder.id) || ''}</span>
            </a>
          </li>
        {/each}
      </ul>
    {/if}

    {#if !workspace.tree}
      <p class="mt-10 text-sm text-muted-foreground" role="status">Loading diagrams…</p>
    {:else if !diagrams.length}
      <div class="mt-14 grid place-items-center text-center">
        <p class="font-medium">
          {#if needle || type}
            No diagrams match
          {:else if favoritesOnly}
            No favorites yet
          {:else}
            No diagrams here yet
          {/if}
        </p>
        <p class="mt-1 max-w-sm text-sm text-muted-foreground">
          {#if needle || type}
            Try another word or diagram type.
          {:else if favoritesOnly}
            Press the heart on a diagram to find it here. Favorites are kept in this browser.
          {:else}
            Start from a template and build it on the canvas, no code needed.
          {/if}
        </p>
        {#if !needle && !type && !favoritesOnly}
          <div class="mt-4 flex gap-2">
            <Button onclick={() => workspace.create('diagram', path.at(-1)?.id)}
              ><AddIcon />Create a diagram</Button>
            <Button variant="outline" onclick={workspace.importSql}>Import SQL schema</Button>
          </div>
        {/if}
      </div>
    {:else}
      <h2 class="mt-6 mb-2 text-xs font-medium text-muted-foreground">Diagrams</h2>
      {#if dashboardView.value === 'grid'}
        <ul class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
          {#each diagrams as { diagram, type: name } (diagram.id)}
            <li
              class="group relative overflow-hidden rounded-xl border bg-card transition-shadow focus-within:border-[var(--canvas-select)] hover:shadow-md">
              <a href={`${home}/diagram/${diagram.id}`} class="block outline-none">
                <DiagramThumbnail
                  class="h-40"
                  source={{
                    code: diagram.currentContent,
                    config: diagram.currentConfig,
                    visualLayout: diagram.visualLayout
                  }} />
                <div class="border-t py-2.5 pr-20 pl-3">
                  <h3 class="truncate text-sm font-medium" title={diagram.title}>
                    {diagram.title}
                  </h3>
                  <p class="mt-0.5 truncate text-xs text-muted-foreground">
                    {name} · {timeAgo(diagram.updatedAt)}
                  </p>
                </div>
              </a>
              <div class="absolute right-2 bottom-3 flex">
                {@render favorite(diagram)}
                {@render menu(diagram)}
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <ul class="divide-y overflow-hidden rounded-xl border bg-card">
          {#each diagrams as { diagram, type: name } (diagram.id)}
            <li class="flex items-center gap-2 pr-2 hover:bg-muted/50">
              <a
                href={`${home}/diagram/${diagram.id}`}
                class="flex min-w-0 flex-1 items-center gap-3 px-3 py-2">
                <DiagramThumbnail
                  class="h-10 w-14 shrink-0 rounded border p-1!"
                  source={{
                    code: diagram.currentContent,
                    config: diagram.currentConfig,
                    visualLayout: diagram.visualLayout
                  }} />
                <span class="min-w-0 flex-1 truncate text-sm font-medium">{diagram.title}</span>
                <span class="hidden w-40 truncate text-xs text-muted-foreground @min-[48rem]:block"
                  >{name}</span>
                <span class="hidden w-32 text-xs text-muted-foreground @min-[40rem]:block"
                  >{timeAgo(diagram.updatedAt)}</span>
              </a>
              {@render favorite(diagram)}
              {@render menu(diagram)}
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  </div>
</div>
