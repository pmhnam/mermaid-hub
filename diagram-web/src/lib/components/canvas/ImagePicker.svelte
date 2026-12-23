<script lang="ts">
  /** Asks for the address of a picture and checks that it can be shown. */
  import { base } from '$app/paths';
  import { canShowPicture, pictureUrl } from '$/visual/pictures';
  import { untrack } from 'svelte';

  let {
    onpick,
    submitLabel = 'Add picture',
    value = ''
  }: {
    onpick: (url: string) => void;
    submitLabel?: string;
    /** The current picture, when changing the one of a node. */
    value?: string;
  } = $props();

  const sample = `${base}/images/sample-picture.svg`;
  let text = $state(untrack(() => value));
  let error = $state('');
  let checking = $state(false);
  let gone = false;
  $effect(() => () => {
    gone = true;
  });

  const pick = async (url: string | undefined): Promise<void> => {
    error = '';
    if (!url) {
      error = 'Enter the web address of a picture.';
      return;
    }
    checking = true;
    const shown = await canShowPicture(url);
    checking = false;
    if (gone) return;
    if (shown) onpick(url);
    else error = 'No picture could be loaded from this address.';
  };
</script>

<form
  class="space-y-2"
  onsubmit={(event) => {
    event.preventDefault();
    void pick(pictureUrl(text));
  }}>
  <label class="block text-xs font-semibold"
    >Picture address<!-- svelte-ignore a11y_autofocus -->
    <input
      bind:value={text}
      class="mt-1.5 h-9 w-full min-w-0 rounded-lg border bg-background px-2 text-sm font-normal outline-none focus:border-[var(--canvas-select)]"
      placeholder="https://example.com/picture.png"
      autofocus
      autocomplete="off"
      spellcheck="false"
      onfocus={(event) => event.currentTarget.select()} /></label>
  {#if error}<p class="text-xs text-destructive" role="alert">{error}</p>{/if}
  <button
    class="canvas-pill w-full font-medium"
    type="submit"
    disabled={checking || !text.trim() || text.trim() === value}
    >{checking ? 'Loading…' : submitLabel}</button>
</form>
<button
  class="canvas-tile mt-3 w-full grid-cols-[auto_1fr] gap-3 border-border p-2 text-left text-xs"
  disabled={checking}
  onclick={() => pick(new URL(sample, window.location.href).href)}>
  <img src={sample} alt="" class="size-12 rounded border" />
  <span class="justify-self-start">Use the sample picture</span>
</button>
