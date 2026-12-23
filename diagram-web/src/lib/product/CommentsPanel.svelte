<script lang="ts">
  import { Button } from '$/components/ui/button';
  import { timeAgo } from '$/util/timeAgo';
  import CloseIcon from '~icons/material-symbols/close-rounded';
  import RefreshIcon from '~icons/material-symbols/refresh-rounded';
  import SearchIcon from '~icons/material-symbols/search-rounded';
  import { auth } from './auth.svelte';
  import type { DiagramComment } from './types';
  let {
    diagramId,
    labelOf = (id) => id,
    open = $bindable(),
    target = $bindable(),
    owner
  }: {
    diagramId: string;
    /** What the part of the diagram with this id says. */
    labelOf?: (id: string) => string;
    open: boolean;
    owner: boolean;
    target?: string;
  } = $props();
  let comments = $state<DiagramComment[]>([]);
  let body = $state('');
  let error = $state('');
  let busy = $state(false);
  let loaded = $state(false);
  let resolved = $state(false);
  let query = $state('');
  let input: HTMLTextAreaElement | undefined = $state();
  let generation = 0;

  const needle = $derived(query.trim().toLowerCase());
  const openCount = $derived(comments.filter((comment) => !comment.resolved).length);
  const shown = $derived(
    comments.filter(
      (comment) =>
        comment.resolved === resolved &&
        `${comment.body} ${comment.authorName} ${comment.target ?? ''}`
          .toLowerCase()
          .includes(needle)
    )
  );

  const load = async () => {
    const current = generation;
    try {
      const result = await auth.api.getComments(diagramId);
      if (current === generation) {
        comments = result;
        loaded = true;
      }
    } catch (caught) {
      if (current === generation)
        error = caught instanceof Error ? caught.message : 'Unable to load comments';
    }
  };
  $effect(() => {
    if (!open) return;
    generation++;
    error = '';
    loaded = false;
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 15000);
    return () => {
      clearInterval(timer);
      generation++;
    };
  });
  $effect(() => {
    if (open && target) {
      resolved = false;
      input?.focus();
    }
  });
  const mutate = async (action: () => Promise<unknown>) => {
    busy = true;
    error = '';
    try {
      await action();
      await load();
    } catch (caught) {
      error = caught instanceof Error ? caught.message : 'Unable to save comment';
    } finally {
      busy = false;
    }
  };
</script>

{#if open}
  <div
    class="absolute inset-0 z-40 flex flex-col border-l bg-card text-card-foreground md:relative md:inset-auto md:w-80 md:shrink-0"
    role="dialog"
    aria-label="Comments">
    <header class="flex h-12 shrink-0 items-center gap-1 border-b pr-2 pl-4">
      <h2 class="flex-1 text-sm font-semibold">Comments</h2>
      <button class="canvas-button" title="Refresh" aria-label="Refresh" onclick={load}
        ><RefreshIcon class="size-[18px]" /></button>
      <button class="canvas-button" title="Close" aria-label="Close" onclick={() => (open = false)}
        ><CloseIcon class="size-[18px]" /></button>
    </header>
    <div class="space-y-2 px-3 pt-3 pb-2">
      <div
        class="flex rounded-lg bg-muted p-0.5 text-xs font-medium"
        role="group"
        aria-label="Show">
        {#each [false, true] as value (value)}
          <button
            class={['flex-1 rounded-md py-1.5', resolved === value && 'bg-background shadow-sm']}
            aria-pressed={resolved === value}
            onclick={() => (resolved = value)}
            >{value ? 'Resolved' : 'Open'}{#if !value && openCount}<span
                class="ml-1 text-muted-foreground">{openCount}</span
              >{/if}</button>
        {/each}
      </div>
      {#if comments.length > 3}
        <label class="flex h-8 items-center gap-2 rounded-lg border px-2 text-xs">
          <SearchIcon class="size-4 text-muted-foreground" />
          <input
            class="min-w-0 flex-1 bg-transparent outline-none"
            type="search"
            placeholder="Search comments"
            aria-label="Search comments"
            bind:value={query} />
        </label>
      {/if}
    </div>
    <div class="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-3">
      {#if !loaded && !error}<p class="p-2 text-sm text-muted-foreground" role="status">
          Loading comments…
        </p>{/if}
      {#each shown as comment (comment.id)}
        <article class="rounded-xl border p-3">
          <div class="flex items-center gap-2 text-xs">
            <span
              class="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--canvas-bar-active)] text-[11px] font-semibold uppercase"
              aria-hidden="true">{comment.authorName.trim()[0]}</span>
            <strong class="min-w-0 flex-1 truncate">{comment.authorName}</strong>
            <time
              class="shrink-0 text-muted-foreground"
              datetime={comment.createdAt}
              title={new Date(comment.createdAt).toLocaleString()}
              >{timeAgo(comment.createdAt)}</time>
          </div>
          {#if comment.target}<button
              class="mt-2 max-w-full truncate rounded-full bg-muted px-2 py-0.5 text-xs text-[var(--canvas-select)] hover:underline"
              title="Show in the diagram"
              onclick={() =>
                window.dispatchEvent(
                  new CustomEvent('mermaid-locate-node', { detail: comment.target })
                )}>{labelOf(comment.target)}</button
            >{/if}
          <p class="my-2 text-sm break-words whitespace-pre-wrap">{comment.body}</p>
          {#if owner || comment.authorId === auth.current.user?.id}<div class="-ml-2 flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                class="h-7 px-2 text-xs"
                disabled={busy}
                onclick={() =>
                  mutate(() => auth.api.resolveComment(diagramId, comment.id, !comment.resolved))}
                >{comment.resolved ? 'Reopen' : 'Resolve'}</Button
              ><Button
                size="sm"
                variant="ghost"
                class="h-7 px-2 text-xs text-muted-foreground"
                aria-label="Delete comment"
                disabled={busy}
                onclick={() => mutate(() => auth.api.deleteComment(diagramId, comment.id))}
                >Delete</Button>
            </div>{/if}
        </article>
      {:else}{#if loaded}
          <div class="px-4 py-10 text-center text-sm text-muted-foreground">
            {#if needle}
              No comments match.
            {:else if resolved}
              Nothing resolved yet.
            {:else}
              No open comments. Select a node and press Comment to talk about that part.
            {/if}
          </div>{/if}{/each}
      {#if comments.length === 100}<p class="text-xs text-muted-foreground">
          Showing the latest 100 comments.
        </p>{/if}
    </div>
    <form
      class="space-y-2 border-t p-3"
      onsubmit={(event) => {
        event.preventDefault();
        void mutate(async () => {
          await auth.api.addComment(diagramId, body.trim(), target);
          body = '';
          resolved = false;
        });
      }}>
      {#if target}<p class="flex items-center gap-1 text-xs text-muted-foreground">
          On <span class="truncate font-medium text-foreground">{labelOf(target)}</span><button
            type="button"
            class="rounded px-1 hover:bg-muted"
            aria-label="Remove comment target"
            onclick={() => (target = undefined)}>×</button>
        </p>{/if}
      <textarea
        bind:this={input}
        aria-label="Comment"
        disabled={busy}
        class="block h-20 w-full resize-none rounded-lg border bg-background p-2.5 text-sm"
        bind:value={body}
        maxlength="4000"
        required
        placeholder="Add a comment"
        onkeydown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey))
            event.currentTarget.form?.requestSubmit();
        }}></textarea>
      {#if error}<p role="alert" class="text-sm text-destructive">{error}</p>{/if}
      <Button type="submit" size="sm" class="w-full" disabled={busy || !body.trim()}
        >Post comment</Button>
    </form>
  </div>
{/if}
