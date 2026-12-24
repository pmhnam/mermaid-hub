<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import AppearanceToggle from '$lib/components/AppearanceToggle.svelte';
  import SqlImportDialog from '$lib/components/SqlImportDialog.svelte';
  import ImportIcon from '~icons/material-symbols/upload-file-outline-rounded';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Input } from '$lib/components/ui/input';
  import CreateDialog, { type Creation } from '$lib/product/CreateDialog.svelte';
  import { isFavorite, provideWorkspace } from '$lib/product/workspace.svelte';
  import { auth } from '$lib/product/auth.svelte';
  import { ApiError } from '$lib/product/api';
  import AccountDialog from '$lib/product/AccountDialog.svelte';
  import McpAccessDialog from '$lib/product/McpAccessDialog.svelte';
  import {
    folderDescendantIds,
    folderPath,
    removeTreeDiagram,
    removeTreeFolder,
    replaceTreeDiagram,
    replaceTreeFolder,
    toTreeRows
  } from '$lib/product/tree';
  import type { Diagram, WorkspaceTree } from '$lib/product/types';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { onMount, type Snippet } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import ChevronRight from '~icons/material-symbols/chevron-right-rounded';
  import CollapseIcon from '~icons/material-symbols/keyboard-double-arrow-left-rounded';
  import AiToolsIcon from '~icons/material-symbols/smart-toy-outline-rounded';
  import DiagramIcon from '~icons/material-symbols/account-tree-outline-rounded';
  import FavoriteIcon from '~icons/material-symbols/favorite-outline-rounded';
  import HomeIcon from '~icons/material-symbols/home-outline-rounded';
  import FolderIcon from '~icons/material-symbols/folder-outline-rounded';
  import MenuIcon from '~icons/material-symbols/menu-rounded';
  import MoreIcon from '~icons/material-symbols/more-horiz';
  import PlusIcon from '~icons/material-symbols/add-rounded';
  import SignOutIcon from '~icons/material-symbols/logout-rounded';

  const { children, params }: { children: Snippet; params: { workspaceId: string } } = $props();
  let tree = $state<WorkspaceTree | null>(null);
  let error = $state('');
  let sidebarOpen = $state(false);
  let sidebarCollapsed = $state(false);
  /** The editor has the whole window, and a menu of its own. */
  const editing = $derived(Boolean(page.params.diagramId));
  let sqlImportOpen = $state(false);
  let accountOpen = $state(false);
  let mcpOpen = $state(false);
  const importSchema = async (code: string, title: string) => {
    const diagram = await auth.api.createDiagram(params.workspaceId, {
      currentConfig: '{}',
      currentContent: code,
      title
    });
    await loadTree();
    sidebarOpen = false;
    await goto(`${base}/workspace/${params.workspaceId}/diagram/${diagram.id}`);
  };
  let creation = $state<{ folderId?: string; kind: 'diagram' | 'folder' } | null>(null);
  let management = $state<{ id: string; kind: 'diagram' | 'folder' } | null>(null);
  let managementName = $state('');
  let managementParentId = $state('');
  let mutating = $state(false);
  const closedFolders = new SvelteSet<string>();
  let rows = $derived(
    tree
      ? toTreeRows(tree).filter((row) => {
          const parent = row.folder ? row.folder.parentId : row.diagram?.folderId;
          return !folderPath(tree?.folders ?? [], parent).some(({ id }) => closedFolders.has(id));
        })
      : []
  );
  const home = $derived(`${base}/workspace/${params.workspaceId}`);
  const view = $derived(page.params.diagramId ? undefined : page.url.searchParams.get('view'));
  const openFolder = $derived(
    page.params.diagramId ? undefined : page.url.searchParams.get('folder')
  );
  let unavailableFolderTargets = $derived(
    tree && management?.kind === 'folder'
      ? [...folderDescendantIds(tree.folders, management.id)]
      : []
  );

  const loadTree = async (): Promise<void> => {
    tree = await auth.api.getWorkspaceTree(params.workspaceId);
  };

  onMount(async () => {
    await auth.initialize();
    if (auth.current.status !== 'authenticated') {
      const redirect = encodeURIComponent(window.location.pathname + window.location.search);
      await goto(`${base}/login?redirect=${redirect}`);
      return;
    }
    try {
      await loadTree();
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        await goto(`${base}/login`);
      } else {
        error = caught instanceof ApiError ? caught.message : 'Unable to load this workspace.';
      }
    }
  });

  const openCreation = (kind: 'diagram' | 'folder', folderId?: string): void => {
    creation = { folderId, kind };
    management = null;
    sidebarOpen = false;
    error = '';
  };

  const folderLabel = (folderId: string): string =>
    folderPath(tree?.folders ?? [], folderId)
      .map((folder) => folder.name)
      .join(' / ');

  const openManagement = (kind: 'diagram' | 'folder', id: string): void => {
    if (!tree) return;
    const item =
      kind === 'folder'
        ? tree.folders.find((folder) => folder.id === id)
        : tree.diagrams.find((diagram) => diagram.id === id);
    if (!item) return;
    management = { id, kind };
    managementName = 'name' in item ? item.name : item.title;
    managementParentId = ('parentId' in item ? item.parentId : item.folderId) ?? '';
    creation = null;
    sidebarOpen = false;
    error = '';
  };

  const create = async ({
    code,
    config,
    folderId,
    name
  }: Creation): Promise<string | undefined> => {
    if (!creation) return;
    const { kind } = creation;
    try {
      if (kind === 'folder') {
        await auth.api.createFolder(params.workspaceId, { name, parentId: folderId });
        await loadTree();
      } else {
        const diagram = await auth.api.createDiagram(params.workspaceId, {
          currentConfig: config,
          currentContent: code,
          folderId,
          title: name
        });
        await loadTree();
        await goto(`${home}/diagram/${diagram.id}`);
      }
      creation = null;
    } catch (caught) {
      return caught instanceof ApiError ? caught.message : `Unable to create ${kind}.`;
    }
  };

  const duplicate = async (source: Diagram): Promise<string | undefined> => {
    error = '';
    try {
      const copy = await auth.api.createDiagram(params.workspaceId, {
        currentConfig: source.currentConfig,
        currentContent: source.currentContent,
        folderId: source.folderId ?? undefined,
        title: `${source.title.slice(0, 150)} copy`
      });
      if (source.visualLayout)
        await auth.api.updateDiagram(copy.id, { visualLayout: source.visualLayout });
      await loadTree();
      return copy.id;
    } catch (caught) {
      error = caught instanceof ApiError ? caught.message : 'Unable to duplicate this diagram.';
    }
  };

  const updateItem = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    if (!tree || !management || !managementName.trim()) return;
    const currentManagement = management;
    mutating = true;
    error = '';
    try {
      if (currentManagement.kind === 'folder') {
        const updated = await auth.api.updateFolder(currentManagement.id, {
          name: managementName.trim(),
          parentId: managementParentId || null
        });
        tree = replaceTreeFolder(tree, updated);
      } else {
        const updated = await auth.api.updateDiagram(currentManagement.id, {
          folderId: managementParentId || null,
          title: managementName.trim()
        });
        tree = replaceTreeDiagram(tree, updated);
        window.dispatchEvent(new CustomEvent('product-diagram-updated', { detail: updated }));
      }
      management = null;
    } catch (caught) {
      error =
        caught instanceof ApiError ? caught.message : `Unable to update ${currentManagement.kind}.`;
    } finally {
      mutating = false;
    }
  };

  const remove = async (kind: 'diagram' | 'folder', id: string): Promise<void> => {
    if (!tree) return;
    const label =
      kind === 'folder'
        ? tree.folders.find((folder) => folder.id === id)?.name
        : tree.diagrams.find((diagram) => diagram.id === id)?.title;
    if (!confirm(`Delete ${kind} "${label}"? This cannot be undone.`)) return;
    mutating = true;
    error = '';
    try {
      if (kind === 'folder') {
        const removed = folderDescendantIds(tree.folders, id);
        const activeDiagram = tree.diagrams.find((diagram) => diagram.id === page.params.diagramId);
        await auth.api.deleteFolder(id);
        tree = removeTreeFolder(tree, id);
        const inside = activeDiagram?.folderId && removed.has(activeDiagram.folderId);
        if (inside || (openFolder && removed.has(openFolder))) await goto(home);
      } else {
        await auth.api.deleteDiagram(id);
        tree = removeTreeDiagram(tree, id);
        if (page.params.diagramId === id) await goto(home);
      }
      management = null;
    } catch (caught) {
      error = caught instanceof ApiError ? caught.message : `Unable to delete ${kind}.`;
    } finally {
      mutating = false;
    }
  };

  const rename = async (diagramId: string, title: string): Promise<string | undefined> => {
    try {
      const updated = await auth.api.updateDiagram(diagramId, { title });
      if (tree) tree = replaceTreeDiagram(tree, updated);
      window.dispatchEvent(new CustomEvent('product-diagram-updated', { detail: updated }));
    } catch (caught) {
      return caught instanceof ApiError ? caught.message : 'Unable to rename this diagram.';
    }
  };

  provideWorkspace({
    create: openCreation,
    duplicate,
    importSql: () => (sqlImportOpen = true),
    manage: openManagement,
    reload: async () => {
      if (tree) await loadTree().catch(() => undefined);
    },
    remove,
    rename,
    get tree() {
      return tree;
    }
  });

  const logout = async (): Promise<void> => {
    await auth.logout();
    await goto(`${base}/login`);
  };
</script>

<svelte:head>
  <title>{tree?.workspace.name ?? 'Workspace'} | Mermaid</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="flex h-dvh overflow-hidden bg-background text-foreground">
  {#if sidebarOpen && !editing}
    <button
      class="fixed inset-0 z-20 bg-slate-950/40 md:hidden"
      aria-label="Close workspace navigation"
      onclick={() => (sidebarOpen = false)}></button>
  {/if}

  <aside
    class={[
      'fixed inset-y-0 left-0 z-30 w-[17rem] shrink-0 flex-col overflow-x-hidden border-r bg-card text-card-foreground transition-[transform,width] md:relative md:translate-x-0',
      editing ? 'hidden' : 'flex',
      sidebarCollapsed ? 'md:w-16' : 'md:w-[17rem]',
      sidebarOpen ? 'translate-x-0' : '-translate-x-full'
    ]}>
    <header class={['pt-4 pb-3', sidebarCollapsed ? 'px-3' : 'px-4']}>
      <div
        class={[
          'flex items-center gap-2',
          sidebarCollapsed ? 'justify-center' : 'justify-between'
        ]}>
        {#if !sidebarCollapsed}
          <a class="flex min-w-0 items-center gap-2.5" href={home}>
            <img src={`${base}/favicon.svg`} alt="" class="size-7 rounded-md" />
            <span class="min-w-0">
              <span class="block truncate text-sm font-semibold"
                >{tree?.workspace.name ?? 'Loading workspace…'}</span>
              <span class="block truncate text-[11px] text-muted-foreground capitalize"
                >{tree?.workspace.kind ?? 'Workspace'}</span>
            </span>
          </a>
        {/if}
        <Button
          class={[
            'hidden size-8 shrink-0 text-muted-foreground md:inline-flex',
            sidebarCollapsed && 'rotate-180'
          ]}
          variant="ghost"
          size="icon"
          aria-label={sidebarCollapsed
            ? 'Expand workspace navigation'
            : 'Collapse workspace navigation'}
          onclick={() => (sidebarCollapsed = !sidebarCollapsed)}><CollapseIcon /></Button>
      </div>
    </header>

    <div class={['grid gap-2 px-3 pb-3', sidebarCollapsed ? 'grid-cols-1' : 'grid-cols-2']}>
      <Button size="sm" title="Create diagram" onclick={() => openCreation('diagram')}>
        <PlusIcon />
        <span class:sr-only={sidebarCollapsed}>Diagram</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        title="Create folder"
        onclick={() => openCreation('folder')}>
        <FolderIcon />
        <span class:sr-only={sidebarCollapsed}>Folder</span>
      </Button>
      <Button
        class={sidebarCollapsed ? undefined : 'col-span-2'}
        size="sm"
        variant="outline"
        aria-label="Import SQL"
        title="Import SQL schema"
        onclick={() => (sqlImportOpen = true)}
        ><ImportIcon /><span class:sr-only={sidebarCollapsed}>Import SQL</span></Button>
    </div>

    <div class="space-y-0.5 px-3 pb-2">
      {#each [{ active: !page.params.diagramId && !view && !openFolder, href: home, Icon: HomeIcon, label: 'All diagrams' }, { active: view === 'favorites', href: `${home}?view=favorites`, Icon: FavoriteIcon, label: 'Favorites' }] as { active, href, Icon, label } (label)}
        <a
          class={[
            'flex h-9 items-center rounded-lg text-sm',
            sidebarCollapsed ? 'justify-center' : 'gap-2.5 px-2',
            active ? 'bg-[var(--canvas-bar-active)]/60 font-medium' : 'hover:bg-muted'
          ]}
          {href}
          title={label}
          aria-label={label}
          aria-current={active ? 'page' : undefined}
          onclick={() => (sidebarOpen = false)}>
          <Icon class="size-[18px] shrink-0" />
          {#if !sidebarCollapsed}
            <span class="flex-1">{label}</span>
            {#if label === 'Favorites'}
              <span class="text-xs text-muted-foreground"
                >{tree?.diagrams.filter((diagram) => isFavorite(diagram.id)).length || ''}</span>
            {/if}
          {/if}
        </a>
      {/each}
    </div>

    <nav
      class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto border-t px-3 py-3"
      aria-label="Workspace diagrams">
      {#if !tree && !error}
        <p class="px-2 py-4 text-sm text-muted-foreground" role="status">Loading documents…</p>
      {:else if rows.length === 0}
        {#if !sidebarCollapsed}
          <p class="px-2 py-2 text-sm leading-6 text-muted-foreground">
            No diagrams yet. Create one to begin.
          </p>
        {/if}
      {:else}
        {#each rows as row (row.folder?.id ?? row.diagram?.id)}
          {#if row.folder}
            {@const folder = row.folder}
            {@const closed = closedFolders.has(folder.id)}
            <div
              class={[
                'flex h-8 items-center rounded-lg text-sm text-muted-foreground',
                sidebarCollapsed ? 'justify-center' : 'gap-1 pr-1',
                openFolder === folder.id
                  ? 'bg-[var(--canvas-bar-active)]/60 text-foreground'
                  : 'hover:bg-muted'
              ]}
              title={folder.name}
              style:padding-left={sidebarCollapsed ? undefined : `${row.depth * 0.8}rem`}>
              {#if sidebarCollapsed}
                <FolderIcon class="size-4" />
              {:else}
                <button
                  class="grid size-6 shrink-0 place-items-center rounded hover:text-foreground"
                  aria-label={`${closed ? 'Open' : 'Close'} folder ${folder.name}`}
                  aria-expanded={!closed}
                  onclick={() =>
                    closed ? closedFolders.delete(folder.id) : closedFolders.add(folder.id)}
                  ><ChevronRight
                    class={['size-4 transition-transform', !closed && 'rotate-90']} /></button>
                <a
                  class="flex min-w-0 flex-1 items-center gap-2 self-stretch"
                  href={`${home}?folder=${folder.id}`}
                  onclick={() => (sidebarOpen = false)}
                  ><FolderIcon class="size-4 shrink-0" /><span class="truncate">{folder.name}</span
                  ></a>
                <button
                  class="grid size-7 shrink-0 place-items-center rounded hover:text-foreground"
                  aria-label={`Manage folder ${folder.name}`}
                  onclick={() => openManagement('folder', folder.id)}><MoreIcon /></button>
              {/if}
            </div>
          {:else if row.diagram}
            {@const diagram = row.diagram}
            {@const active = page.params.diagramId === diagram.id}
            <div
              class={[
                'flex h-8 items-center rounded-lg',
                !sidebarCollapsed && 'pr-1',
                active ? 'bg-[var(--canvas-bar-active)]/60 font-medium' : 'hover:bg-muted'
              ]}
              style:padding-left={sidebarCollapsed
                ? undefined
                : `${(row.depth ? 1.75 : 0.5) + Math.max(0, row.depth - 1) * 0.8}rem`}>
              <a
                class={[
                  'flex h-full min-w-0 flex-1 items-center text-sm',
                  sidebarCollapsed ? 'justify-center' : 'gap-2'
                ]}
                aria-label={diagram.title}
                aria-current={active ? 'page' : undefined}
                title={diagram.title}
                href={`${home}/diagram/${diagram.id}`}
                onclick={() => (sidebarOpen = false)}>
                <DiagramIcon class="size-4 shrink-0 text-muted-foreground" />
                {#if !sidebarCollapsed}<span class="truncate">{diagram.title}</span>{/if}
              </a>
              {#if !sidebarCollapsed}
                <button
                  class="grid size-7 shrink-0 place-items-center rounded text-muted-foreground hover:text-foreground"
                  aria-label={`Manage diagram ${diagram.title}`}
                  onclick={() => openManagement('diagram', diagram.id)}><MoreIcon /></button>
              {/if}
            </div>
          {/if}
        {/each}
      {/if}
    </nav>

    <footer
      class={[
        'flex items-center gap-2 border-t py-3',
        sidebarCollapsed ? 'flex-col justify-center px-3' : 'px-4'
      ]}>
      {#if !sidebarCollapsed}
        <button
          type="button"
          class="-m-1 flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left hover:bg-muted"
          aria-label={`Account settings: ${auth.current.user?.displayName ?? ''}`}
          title="Account settings"
          onclick={() => (accountOpen = true)}>
          <span
            class="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--canvas-bar-active)] text-xs font-semibold uppercase"
            aria-hidden="true">{auth.current.user?.displayName.trim()[0] ?? ''}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm">{auth.current.user?.displayName ?? ''}</span>
            <span class="block truncate text-xs text-muted-foreground"
              >{auth.current.user?.email ?? ''}</span>
          </span>
        </button>
      {/if}
      <AppearanceToggle iconOnly />
      <Button
        class="size-8 shrink-0 text-muted-foreground"
        variant="ghost"
        size="icon"
        aria-label="Connect AI tools"
        title="Connect AI tools"
        onclick={() => (mcpOpen = true)}><AiToolsIcon /></Button>
      <Button
        class="size-8 shrink-0 text-muted-foreground"
        variant="ghost"
        size="icon"
        title="Sign out"
        aria-label="Sign out"
        onclick={logout}><SignOutIcon /></Button>
    </footer>
  </aside>

  <main class="flex min-w-0 flex-1 flex-col">
    <div
      class={[
        'h-14 shrink-0 items-center border-b bg-background/95 px-3 backdrop-blur md:hidden',
        editing ? 'hidden' : 'flex'
      ]}>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Open workspace navigation"
        onclick={() => (sidebarOpen = true)}><MenuIcon /></Button>
      <span class="ml-2 truncate font-medium">{tree?.workspace.name ?? 'Workspace'}</span>
    </div>
    {#if error}
      <div
        class="border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive"
        role="alert">
        {error}
      </div>
    {/if}
    <div class="min-h-0 flex-1">
      {#if auth.current.status === 'authenticated'}
        {@render children()}
      {:else}
        <div class="grid h-full place-items-center text-sm text-muted-foreground" role="status">
          Checking your session…
        </div>
      {/if}
    </div>
  </main>
</div>
<SqlImportDialog bind:open={sqlImportOpen} onImport={importSchema} />
{#if creation}
  <CreateDialog
    {...creation}
    folders={tree?.folders ?? []}
    onclose={() => (creation = null)}
    oncreate={create} />
{/if}
{#if management && tree}
  {@const { id, kind } = management}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) management = null;
    }}>
    <Dialog.Content class="sm:max-w-md">
      <form class="space-y-4" aria-label={`Manage ${kind}`} onsubmit={updateItem}>
        <Dialog.Header>
          <Dialog.Title>{kind === 'folder' ? 'Folder' : 'Diagram'} settings</Dialog.Title>
          <Dialog.Description>Rename it, or move it to another folder.</Dialog.Description>
        </Dialog.Header>
        <div class="space-y-1.5">
          <label for="manage-item-name" class="block text-xs font-medium">
            {kind === 'folder' ? 'Folder name' : 'Diagram title'}
          </label>
          <Input id="manage-item-name" required bind:value={managementName} />
        </div>
        <div class="space-y-1.5">
          <label for="manage-item-parent" class="block text-xs font-medium">
            {kind === 'folder' ? 'Parent folder' : 'Folder'}
          </label>
          <select
            id="manage-item-parent"
            class="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
            bind:value={managementParentId}>
            <option value="">Workspace root</option>
            {#each tree.folders as folder (folder.id)}
              {#if kind === 'diagram' || !unavailableFolderTargets.includes(folder.id)}
                <option value={folder.id}>{folderLabel(folder.id)}</option>
              {/if}
            {/each}
          </select>
        </div>
        {#if error}<p class="text-sm text-destructive" role="alert">{error}</p>{/if}
        <div class="flex justify-between gap-2">
          <Button
            type="button"
            variant="destructive"
            disabled={mutating}
            onclick={() => remove(kind, id)}>Delete</Button>
          <div class="flex gap-2">
            <Button type="button" variant="ghost" onclick={() => (management = null)}
              >Cancel</Button>
            <Button type="submit" disabled={mutating}>Save</Button>
          </div>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Root>
{/if}
<AccountDialog bind:open={accountOpen} />
<McpAccessDialog bind:open={mcpOpen} />
