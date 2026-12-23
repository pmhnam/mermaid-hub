<script lang="ts">
  /** The code next to the canvas: what is edited, whether the drawing follows, and the editor. */
  import type { EditorProps } from '$/types';
  import { editorPanelOpen } from '$/util/editorPanel.svelte';
  import { previewUpdates } from '$/util/previewUpdates.svelte';
  import { updateCodeStore, validatedState } from '$/util/state.svelte';
  import { onMount } from 'svelte';
  import CloseIcon from '~icons/material-symbols/close-rounded';
  import CodeIcon from '~icons/material-symbols/code-rounded';
  import UpdateIcon from '~icons/material-symbols/refresh-rounded';
  import ConfigIcon from '~icons/material-symbols/settings-outline-rounded';
  import Editor from './Editor.svelte';
  import { Switch } from './ui/switch';

  let {
    collaboration,
    isMobile,
    selectionRequest
  }: {
    collaboration?: EditorProps['collaboration'];
    isMobile: boolean;
    selectionRequest?: EditorProps['selectionRequest'];
  } = $props();

  const editorMode = $derived(validatedState.current.editorMode);
  onMount(() => () => previewUpdates.reset());
</script>

<div class={['flex h-full min-h-0 flex-col [container-type:inline-size]', !isMobile && 'p-2']}>
  <div
    class={[
      'flex min-h-0 flex-1 flex-col overflow-hidden bg-background',
      !isMobile && 'rounded-xl border-2 border-[var(--canvas-menu-line)]'
    ]}>
    <div
      class="flex h-11 shrink-0 items-center gap-1 bg-[var(--canvas-pill)] px-2 text-[13px] text-[var(--canvas-ink)]">
      {#each [{ Icon: CodeIcon, label: 'Code', mode: 'code' }, { Icon: ConfigIcon, label: 'Config', mode: 'config' }] as const as { Icon, label, mode } (mode)}
        <button
          class={[
            'flex h-8 items-center gap-2 rounded-md px-2 font-medium',
            editorMode === mode
              ? 'text-[var(--canvas-ink)]'
              : 'text-[var(--canvas-teal)] hover:bg-[var(--canvas-pill-hover)]'
          ]}
          aria-label={label}
          aria-pressed={editorMode === mode}
          title={label}
          onclick={() => updateCodeStore({ editorMode: mode })}
          ><Icon class="size-5" /><span
            class={editorMode === mode ? '' : 'hidden @min-[25rem]:inline'}>{label}</span
          ></button>
      {/each}
      <span class="flex-1"></span>
      {#if !previewUpdates.auto}
        <button
          class="flex h-8 items-center gap-1 rounded-md px-2 font-medium hover:bg-[var(--canvas-pill-hover)] disabled:opacity-40"
          disabled={!previewUpdates.pending}
          title="Draw the code as it is now"
          onclick={() => previewUpdates.update()}
          ><UpdateIcon class="size-4" /><span class="sr-only @min-[27rem]:not-sr-only">Update</span
          ></button>
      {/if}
      <label
        class="flex h-8 items-center gap-2 px-1"
        title="Draw the diagram again while the code changes">
        <Switch
          bind:checked={
            () => previewUpdates.auto,
            (next) => {
              previewUpdates.auto = next;
            }
          }
          class="data-[state=checked]:bg-[var(--canvas-teal)] data-[state=unchecked]:bg-slate-400"
          aria-label="Auto-Update" />
        <span class="hidden @min-[20rem]:inline" aria-hidden="true">Auto-Update</span>
      </label>
      {#if !isMobile}
        <span class="mx-1 h-6 w-px bg-[var(--canvas-pill-active)]"></span>
        <button
          class="grid size-8 place-items-center rounded-md hover:bg-[var(--canvas-pill-hover)]"
          aria-label="Hide code"
          title="Hide code"
          onclick={() => (editorPanelOpen.value = false)}><CloseIcon class="size-5" /></button>
      {/if}
    </div>
    <div class="min-h-0 flex-1">
      <Editor {collaboration} {isMobile} {selectionRequest} />
    </div>
  </div>
</div>
