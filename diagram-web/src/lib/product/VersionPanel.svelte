<script lang="ts">
  import * as Dialog from '$/components/ui/dialog';
  import { Button } from '$/components/ui/button';
  import EmbedView from '$/components/EmbedView.svelte';
  import { PanZoomState } from '$/util/panZoom';
  import { createVersionDiff } from './version-diff';
  import type { DiagramVersion, DiagramVersionSummary } from './types';
  import { mode } from 'mode-watcher';
  import CloseIcon from '~icons/material-symbols/close-rounded';
  let {
    open = $bindable(),
    versions,
    selected,
    loading,
    message = $bindable(),
    feedback,
    canSave,
    canRestore,
    diff,
    onSelect,
    onSave,
    onRestore
  }: {
    open: boolean;
    versions: DiagramVersionSummary[];
    selected: DiagramVersion | null;
    loading: boolean;
    message: string;
    feedback: string;
    canSave: boolean;
    canRestore: boolean;
    diff: ReturnType<typeof createVersionDiff> | null;
    onSelect: (version: DiagramVersionSummary) => void;
    onSave: () => void;
    onRestore: () => void;
  } = $props();
  const types: Record<DiagramVersion['type'], string> = {
    checkpoint: 'Saved automatically',
    manual: 'Saved by hand',
    restore: 'Restored'
  };
  const when = (date: string): string =>
    new Date(date).toLocaleString(undefined, {
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      month: 'short',
      year: new Date(date).getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
    });
  let detailOpen = $state(false);
  $effect(() => {
    if (!open) detailOpen = false;
  });
  const camera = new PanZoomState();
  let tab = $state<'preview' | 'changes'>('changes');
  const configuration = $derived.by(() => {
    try {
      return JSON.parse(selected?.config || '{}');
    } catch {
      return {};
    }
  });
</script>

{#if open}
  <aside class="side-panel" aria-label="Version history">
    <header>
      <h2>Version history</h2>
      <button class="canvas-button" title="Close" aria-label="Close" onclick={() => (open = false)}
        ><CloseIcon class="size-5" /></button>
    </header>
    {#if canSave}<form
        class="flex shrink-0 gap-2 border-b-2 border-[var(--canvas-menu-line)] p-3"
        onsubmit={(event) => {
          event.preventDefault();
          onSave();
        }}>
        <input
          class="h-10 min-w-0 flex-1 rounded-lg border-2 border-[var(--canvas-pill-active)] bg-transparent px-3 text-sm outline-none focus:border-[var(--canvas-teal)]"
          aria-label="Version note"
          placeholder="Version note (optional)"
          bind:value={message} /><button class="canvas-action h-10! px-4! text-sm!" type="submit"
          >Save</button>
      </form>{/if}
    {#if feedback}<p class="shrink-0 px-4 pt-3 text-sm text-[var(--canvas-teal)]" role="status">
        {feedback}
      </p>{/if}
    <nav class="thin-scroll min-h-0 flex-1 overflow-y-auto p-3" aria-label="Saved versions">
      {#if loading && !versions.length}<p
          class="p-2 text-sm text-[var(--canvas-soft-ink)]"
          role="status">
          Loading versions…
        </p>
      {:else if !versions.length}<p class="p-4 text-center text-sm text-[var(--canvas-soft-ink)]">
          No checkpoints yet. Save a version to mark an important change.
        </p>
      {:else}<ol class="timeline">
          {#each versions as version, index (version.id)}<li class:latest={index === 0}>
              <button
                class="w-full rounded-lg px-3 py-2 text-left hover:bg-[var(--canvas-bar-hover)] aria-[current=true]:bg-[var(--canvas-pill)]"
                aria-current={detailOpen && selected?.id === version.id ? 'true' : undefined}
                onclick={() => {
                  onSelect(version);
                  detailOpen = true;
                }}
                ><span class="flex items-center gap-2"
                  ><time class="flex-1 text-sm font-semibold" datetime={version.createdAt}
                    >{when(version.createdAt)}</time
                  >{#if index === 0}<span
                      class="rounded-full bg-[var(--canvas-soft-ink)] px-2 py-0.5 text-[11px] leading-4 text-[var(--canvas-menu)]"
                      >Latest</span
                    >{/if}</span
                ><span class="mt-0.5 block truncate text-[13px] text-[var(--canvas-soft-ink)]"
                  >v{version.versionNumber} · {version.message || types[version.type]}</span
                ></button>
            </li>{/each}
        </ol>{/if}
    </nav>
  </aside>
{/if}

<Dialog.Root
  bind:open={() => open && detailOpen && Boolean(selected && diff), (next) => (detailOpen = next)}>
  <Dialog.Content
    class="canvas-dialog flex h-[85dvh] max-h-[900px] flex-col gap-0 overflow-hidden p-0! sm:max-w-5xl">
    {#if selected && diff}
      <Dialog.Header class="flex-row items-center gap-4 space-y-0 py-5 pr-14 pl-6">
        <Dialog.Title class="flex-1 text-xl font-bold"
          >Version {selected.versionNumber} preview and diff</Dialog.Title>
        {#if canRestore}<button class="canvas-action h-10!" onclick={onRestore}>Restore</button
          >{/if}
      </Dialog.Header>
      <div class="flex gap-2 border-b px-6 pb-3">
        <Button
          size="sm"
          variant={tab === 'changes' ? 'secondary' : 'ghost'}
          onclick={() => (tab = 'changes')}>Changes</Button
        ><Button
          size="sm"
          variant={tab === 'preview' ? 'secondary' : 'ghost'}
          onclick={() => (tab = 'preview')}>Diagram preview</Button>
      </div>
      {#if tab === 'preview'}<div class="min-h-0 flex-1 bg-background">
          <EmbedView
            code={selected.content}
            config={configuration}
            panZoomState={camera}
            appearance={mode.current}
            visualLayout={selected.visualLayout ?? undefined}
            dark={mode.current === 'dark'} />
        </div>
      {:else}<div class="min-h-0 flex-1 space-y-4 overflow-auto p-4">
          {#each [{ title: 'Diagram source', parts: diff.content }, { title: 'Configuration', parts: diff.config }] as section (section.title)}<div>
              <h3 class="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {section.title}
              </h3>
              <pre
                class="overflow-auto rounded-lg border bg-muted/30 p-3 text-xs leading-6">{#each section.parts as part, index (index)}<span
                    class={part.added
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                      : part.removed
                        ? 'bg-rose-500/15 text-rose-800 dark:text-rose-300'
                        : 'text-muted-foreground'}
                    >{part.added ? '+ ' : part.removed ? '− ' : '  '}{part.value}</span
                  >{/each}</pre>
            </div>{/each}
        </div>{/if}
    {/if}
  </Dialog.Content>
</Dialog.Root>

<style>
  .timeline li {
    position: relative;
    padding-left: 1rem;
  }
  .timeline li::before {
    position: absolute;
    top: 1rem;
    left: 0;
    z-index: 1;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 9999px;
    background: var(--canvas-pill-active);
    content: '';
  }
  .timeline li.latest::before {
    background: #e0095f;
  }
  .timeline li:not(:last-child)::after {
    position: absolute;
    top: 1.25rem;
    bottom: -1rem;
    left: 0.1875rem;
    width: 2px;
    background: var(--canvas-menu-line);
    content: '';
  }
</style>
