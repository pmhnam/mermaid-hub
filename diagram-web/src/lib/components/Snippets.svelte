<script lang="ts">
  /** Pieces of code for the current type of diagram, below the editor. */
  import { snippetGroups, snippetType, type Snippet } from '$/snippets/catalog';
  import { findHeaderIndex, scanLines } from '$/visual/edit/common';
  import { snippetsOpen as open } from '$/util/editorPanel.svelte';
  import SnippetsIcon from '~icons/material-symbols/data-array-rounded';
  import CloseIcon from '~icons/material-symbols/unfold-less-rounded';
  import OpenIcon from '~icons/material-symbols/unfold-more-rounded';
  import SnippetIcon from './SnippetIcon.svelte';

  let { code, onpick }: { code: string; onpick: (snippet: Snippet) => void } = $props();

  const type = $derived.by(() => {
    const lines = scanLines(code);
    return snippetType(lines[findHeaderIndex(lines)]?.content ?? '');
  });
  const groups = $derived(snippetGroups(type));
</script>

{#if groups.length}
  <section
    class={[
      'flex shrink-0 flex-col border-t-2 border-[var(--canvas-menu-line)] bg-background [container-type:inline-size]',
      open.value && 'h-[45%] min-h-40'
    ]}
    aria-label="Snippets">
    <button
      class="flex h-12 w-full shrink-0 items-center gap-3 px-4 text-left text-sm font-medium text-[var(--canvas-ink)] hover:bg-[var(--canvas-menu)]"
      aria-expanded={open.value}
      onclick={() => (open.value = !open.value)}>
      <SnippetsIcon class="size-5" />
      <span class="flex-1">Snippets</span>
      {#if open.value}<CloseIcon class="size-5" />{:else}<OpenIcon class="size-5" />{/if}
    </button>
    {#if open.value}
      <div class="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {#each groups as { items, title } (`${type} ${title}`)}
          <h3 class="mt-4 mb-2 text-[13px] font-medium text-muted-foreground first:mt-1">
            {title}
          </h3>
          <div class="grid gap-2 @min-[17rem]:grid-cols-2 @min-[40rem]:grid-cols-3">
            {#each items as snippet (snippet.label)}
              <button
                class="flex min-h-11 min-w-0 items-center gap-2 rounded-md bg-[var(--canvas-menu)] px-3 py-2 text-left text-[13px] text-[var(--canvas-ink)] hover:bg-[var(--canvas-pill)] focus-visible:outline-2 focus-visible:outline-[var(--canvas-select)]"
                onclick={() => onpick(snippet)}>
                <SnippetIcon icon={snippet.icon} class="h-6 w-8 shrink-0" />
                <span class="min-w-0 leading-4">{snippet.label}</span>
              </button>
            {/each}
          </div>
        {/each}
      </div>
    {/if}
  </section>
{/if}
