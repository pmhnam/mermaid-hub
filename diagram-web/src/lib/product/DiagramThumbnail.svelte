<script lang="ts">
  import { mode } from 'mode-watcher';
  import BrokenIcon from '~icons/material-symbols/broken-image-outline-rounded';
  import DiagramIcon from '~icons/material-symbols/account-tree-outline-rounded';
  import type { ThumbnailSource } from './thumbnail';

  let {
    class: className,
    source
  }: {
    class?: string;
    source: ThumbnailSource;
  } = $props();

  let element: HTMLDivElement | undefined = $state();
  let visible = $state(false);
  let picture = $state('');
  let failed = $state(false);

  // Only what is scrolled into view is drawn.
  $effect(() => {
    if (!element || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) visible = true;
      },
      { rootMargin: '200px' }
    );
    observer.observe(element);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (!visible) return;
    const leaving = new AbortController();
    const { signal } = leaving;
    const drawn = source;
    const appearance = mode.current === 'dark' ? 'dark' : 'light';
    // Mermaid comes with it, and the page around the picture is of use before that.
    import('./thumbnail')
      .then(({ diagramThumbnail }) => diagramThumbnail(drawn, appearance, signal))
      .then((url) => {
        if (signal.aborted) return;
        picture = url;
        failed = false;
      })
      .catch(() => {
        if (signal.aborted) return;
        picture = '';
        failed = true;
      });
    return () => leaving.abort();
  });
</script>

<div
  bind:this={element}
  class={['grid place-items-center overflow-hidden bg-muted/60 p-3', className]}
  aria-hidden="true">
  {#if picture}
    <img src={picture} alt="" class="size-full min-h-0 min-w-0 object-contain" draggable="false" />
  {:else if failed}
    <BrokenIcon class="size-8 text-muted-foreground/60" />
  {:else}
    <DiagramIcon class="size-8 animate-pulse text-muted-foreground/40" />
  {/if}
</div>
