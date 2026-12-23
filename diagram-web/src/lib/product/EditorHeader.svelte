<script lang="ts">
  /** The bar above the editor. */
  import { base } from '$app/paths';
  import { diagramDocs } from '$/util/diagramDocs';
  import { validatedState } from '$/util/state.svelte';
  import { presenceInitials } from '$lib/product/collaboration/presence';
  import type { ResourceRole } from '$lib/product/types';
  import { isFavorite, toggleFavorite } from '$lib/product/workspace.svelte';
  import { tick } from 'svelte';
  import CommentIcon from '~icons/material-symbols/comment-outline';
  import DocsIcon from '~icons/material-symbols/article-outline';
  import DownloadIcon from '~icons/material-symbols/download-rounded';
  import FavoriteIcon from '~icons/material-symbols/favorite-outline-rounded';
  import FavoriteFilledIcon from '~icons/material-symbols/favorite-rounded';
  import HistoryIcon from '~icons/material-symbols/history-rounded';
  import DiagramMenu from './DiagramMenu.svelte';
  import EditorMenu from './EditorMenu.svelte';

  let {
    commentsOpen,
    diagramId,
    folder,
    historyOpen,
    mobilePanel = $bindable(),
    oncomments,
    ondelete,
    onduplicate,
    onexport,
    onhistory,
    onmove,
    onrename,
    onshare,
    onshortcuts,
    presence,
    ready,
    role,
    status,
    title,
    workspaceId
  }: {
    commentsOpen: boolean;
    diagramId: string;
    folder?: { id: string; name: string };
    historyOpen: boolean;
    mobilePanel: 'editor' | 'preview';
    oncomments: () => void;
    ondelete: () => void;
    onduplicate: () => void;
    onexport: () => void;
    onhistory: () => void;
    onmove: () => void;
    onrename: (title: string) => void;
    onshare: () => void;
    onshortcuts: () => void;
    presence: { color: string; displayName: string; userId: string }[];
    ready: boolean;
    role: ResourceRole;
    status: string;
    title: string;
    workspaceId: string;
  } = $props();

  let renaming = $state(false);
  let nameInput: HTMLInputElement | undefined = $state();
  /** A closing menu gives the focus back to its button, which would end the renaming. */
  const startRenaming = async (): Promise<void> => {
    renaming = true;
    await tick();
    setTimeout(() => {
      nameInput?.focus();
      nameInput?.select();
    }, 60);
  };
  const finishRenaming = (next: string): void => {
    if (!renaming) return;
    renaming = false;
    if (next.trim() && next.trim() !== title) onrename(next.trim());
  };

  const favorite = $derived(isFavorite(diagramId));
  const docs = $derived(diagramDocs(validatedState.current.diagramType));
  const connection = $derived(
    status === 'synced'
      ? role === 'viewer'
        ? 'Live, view only'
        : 'Live and synchronized'
      : status === 'connecting'
        ? 'Connecting...'
        : 'Reconnecting...'
  );
  const tool =
    'grid size-9 shrink-0 place-items-center rounded-lg text-[var(--canvas-ink)] hover:bg-[var(--canvas-pill)] focus-visible:outline-2 focus-visible:outline-[var(--canvas-select)] aria-pressed:bg-[var(--canvas-pill-active)]';
</script>

<header
  class="relative z-[41] flex min-h-[3.625rem] shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--canvas-menu-line)] bg-card px-2 py-2 text-[var(--canvas-ink)] sm:flex-nowrap sm:px-3">
  <div class="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-0">
    <EditorMenu
      {onduplicate}
      onrename={startRenaming}
      {onshortcuts}
      {ready}
      renameable={role !== 'viewer'}
      {workspaceId} />
    <a class="shrink-0" href={`${base}/workspace/${workspaceId}`} title="Dashboard"
      ><img src={`${base}/favicon.svg`} alt="Dashboard" class="size-[30px] rounded-lg" /></a>
    <a
      class="ml-2 hidden max-w-48 shrink-0 truncate text-[15px] font-medium text-[var(--canvas-teal)] hover:underline lg:inline"
      href={`${base}/workspace/${workspaceId}${folder ? `?folder=${folder.id}` : ''}`}
      >{folder?.name ?? 'All diagrams'}</a>
    <span class="hidden px-1 text-[var(--canvas-pill-active)] lg:inline" aria-hidden="true">/</span>
    {#if renaming}
      <input
        bind:this={nameInput}
        class="h-8 w-64 max-w-full min-w-0 rounded-md border border-[var(--canvas-select)] bg-background px-2 text-[15px] font-medium outline-none"
        aria-label="Diagram name"
        maxlength="160"
        value={title}
        onblur={(event) => finishRenaming(event.currentTarget.value)}
        onkeydown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') renaming = false;
        }} />
    {:else}
      <h1 class="min-w-0 truncate text-[15px] font-medium">
        {#if ready && role !== 'viewer'}
          <button
            class="max-w-full truncate rounded-md px-2 py-1 hover:bg-[var(--canvas-pill)]"
            title="Rename"
            onclick={startRenaming}>{title}</button>
        {:else}<span class="px-2">{title}</span>{/if}
      </h1>
    {/if}
    {#if ready}
      <button
        class={[tool, 'hidden sm:grid', favorite && 'text-rose-600']}
        aria-pressed={favorite}
        aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
        title={favorite ? 'Remove from favorites' : 'Add to favorites'}
        onclick={() => toggleFavorite(diagramId)}
        >{#if favorite}<FavoriteFilledIcon class="size-5" />{:else}<FavoriteIcon
            class="size-5" />{/if}</button>
      <DiagramMenu
        {favorite}
        {ondelete}
        {onduplicate}
        onfavorite={() => toggleFavorite(diagramId)}
        {onmove}
        onrename={startRenaming}
        {role} />
    {/if}
    <!-- While everything works there is nothing to read; the words are for screen readers. -->
    <span
      class="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
      title={connection}
      aria-live="polite">
      <span
        class={[
          'size-1.5 shrink-0 rounded-full',
          status === 'synced' ? 'bg-emerald-500' : 'animate-pulse bg-amber-500'
        ]}
        aria-hidden="true"></span>
      <span class={status === 'synced' && role !== 'viewer' ? 'sr-only' : 'truncate'}
        >{connection}</span>
    </span>
  </div>

  <div class="flex items-center gap-1 sm:gap-1.5">
    <div class="mr-1 hidden -space-x-2 sm:flex" aria-label="People viewing this diagram">
      {#each presence.slice(0, 5) as user (user.userId)}
        <span
          data-testid="presence-user"
          class="grid size-8 place-items-center rounded-full border-2 border-card text-[10px] font-bold text-white"
          style={`background-color: ${user.color}`}
          title={user.displayName}>{presenceInitials(user.displayName)}</span>
      {/each}
    </div>
    <button
      class={[tool, 'canvas-tip']}
      aria-label="Comments"
      data-tip="Comments"
      data-tip-side="bottom"
      aria-pressed={commentsOpen}
      onclick={oncomments}><CommentIcon class="size-[22px]" /></button>
    <a
      class={[tool, 'canvas-tip']}
      href={docs.url}
      target="_blank"
      rel="noopener"
      aria-label="Docs"
      data-tip="How to write this diagram"
      data-tip-side="bottom"><DocsIcon class="size-[22px]" /></a>
    <button
      class={[tool, 'canvas-tip']}
      aria-label="Versions"
      data-tip="Version history"
      data-tip-side="bottom"
      aria-pressed={historyOpen}
      onclick={onhistory}><HistoryIcon class="size-[22px]" /></button>
    <button
      class={[tool, 'canvas-tip ml-1 bg-[var(--canvas-pill)] hover:bg-[var(--canvas-pill-hover)]']}
      aria-label="Export"
      data-tip="Export"
      data-tip-side="bottom"
      onclick={onexport}><DownloadIcon class="size-5" /></button>
    {#if role === 'owner'}
      <button
        class="ml-1 h-9 shrink-0 rounded-lg bg-[var(--canvas-solid)] px-4 text-sm font-medium text-[var(--canvas-solid-ink)] hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--canvas-select)]"
        onclick={onshare}>Share</button>
    {/if}
    <div class="ml-1 flex items-center gap-1 rounded-lg bg-[var(--canvas-pill)] p-1 md:hidden">
      {#each [{ label: 'Edit', panel: 'editor' }, { label: 'Preview', panel: 'preview' }] as const as { label, panel } (panel)}
        <button
          class={[
            'h-7 rounded-md px-2 text-xs font-medium',
            mobilePanel === panel && 'bg-background shadow-sm'
          ]}
          aria-pressed={mobilePanel === panel}
          onclick={() => (mobilePanel = panel)}>{label}</button>
      {/each}
    </div>
  </div>
</header>
