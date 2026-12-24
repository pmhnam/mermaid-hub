<script lang="ts">
  import Snippets from '$/components/Snippets.svelte';
  import { Button } from '$/components/ui/button';
  import { TID } from '$/constants';
  import { afterFirstRender } from '$/util/autoSync';
  import { notify } from '$/util/notify';
  import {
    inputState,
    updateCode,
    updateConfig,
    urls,
    validatedState
  } from '$lib/util/state.svelte';
  import { debounce } from 'lodash-es';
  import type { Component } from 'svelte';
  import ExclamationCircleIcon from '~icons/material-symbols/error-outline-rounded';

  import type { Snippet } from '$/snippets/catalog';
  import { applyInsertion, insertionsFor } from '$/snippets/insert';
  import { SOURCE_SELECTION_EVENT, type SourceCursor } from '$/util/canvasEvents';
  import { parse } from '$/util/mermaid';
  import type { EditorProps, SourceInsertionRequest } from '$lib/types';

  const { isMobile, collaboration, selectionRequest } = $props<{
    collaboration?: EditorProps['collaboration'];
    isMobile: boolean;
    selectionRequest?: EditorProps['selectionRequest'];
  }>();
  const onUpdate = (text: string) => {
    if (validatedState.current.editorMode === 'code') {
      updateCode(text);
    } else {
      updateConfig(text);
    }
  };

  // Both editors are large. Each is loaded only where it is used, once the diagram is drawn.
  let editorBox: HTMLDivElement | undefined = $state();
  let isShown = $state(false);
  let CodeEditor = $state.raw<Component<EditorProps>>();
  let hasFailed = $state(false);
  $effect(() => {
    if (!editorBox || isShown) return;
    // A closed panel is still there, without a size.
    const observer = new ResizeObserver(([{ contentRect }]) => {
      isShown = contentRect.width > 0 && contentRect.height > 0;
    });
    observer.observe(editorBox);
    return () => observer.disconnect();
  });
  $effect(() => {
    if (!isShown) return;
    const load = isMobile
      ? () => import('$/components/MobileEditor.svelte')
      : () => import('$/components/DesktopEditor.svelte');
    let isCurrent = true;
    afterFirstRender()
      .then(load)
      .then(
        (loaded) => {
          if (isCurrent) CodeEditor = loaded.default;
        },
        (error: unknown) => {
          console.error('editor failed to load', error);
          if (isCurrent) hasFailed = true;
        }
      );
    return () => {
      isCurrent = false;
    };
  });

  let insertionRequest = $state.raw<SourceInsertionRequest>();
  let insertions = 0;
  /** Where the cursor was last seen, in the code it was seen in. */
  let cursor: SourceCursor | undefined;
  const rememberCursor = (event: Event): void => {
    cursor = (event as CustomEvent<SourceCursor>).detail;
  };
  $effect(() => {
    window.addEventListener(SOURCE_SELECTION_EVENT, rememberCursor);
    return () => window.removeEventListener(SOURCE_SELECTION_EVENT, rememberCursor);
  });
  const isValid = (code: string): Promise<boolean> =>
    parse(code).then(
      () => true,
      () => false
    );

  const insertSnippet = async (snippet: Snippet): Promise<void> => {
    const read = (): string => collaboration?.code.toString() ?? inputState.code;
    const code = read();
    const sameCode = cursor?.code.replaceAll('\r\n', '\n') === code.replaceAll('\r\n', '\n');
    const places = insertionsFor(code, snippet, sameCode ? cursor?.lineNumber : undefined);
    let chosen = places.at(-1);
    // Code with a mistake in it says nothing about where the snippet fits.
    if (code.trim() && (await isValid(code))) {
      const checks = await Promise.all(places.map((place) => isValid(applyInsertion(code, place))));
      chosen = places[checks.indexOf(true)];
    }
    if (read() !== code) return;
    if (!chosen) {
      notify(`“${snippet.label}” does not fit into this diagram.`);
      return;
    }
    const next = applyInsertion(code, chosen);
    insertionRequest = { ...chosen, id: ++insertions, sourceCode: code };
    cursor = {
      code: next,
      column: 1,
      lineNumber: next.slice(0, chosen.start + chosen.text.length).split('\n').length
    };
  };

  let showError = $state(false);

  const showErrorDebounced = debounce(() => {
    showError = true;
  }, 3000);

  $effect(() => {
    if (validatedState.current.error) {
      showErrorDebounced();
    } else {
      showErrorDebounced.cancel();
      showError = false;
    }

    return () => {
      showErrorDebounced.cancel();
    };
  });
</script>

<div class="flex h-full flex-col">
  <div bind:this={editorBox} class="min-h-0 flex-1">
    {#if CodeEditor}
      <CodeEditor {collaboration} {insertionRequest} {onUpdate} {selectionRequest} />
    {:else if hasFailed}
      <div
        class="grid h-full place-content-center justify-items-center gap-3 p-4 text-center text-sm"
        role="alert">
        <p>The code editor could not be loaded. There may be a newer version of this page.</p>
        <Button size="sm" variant="outline" onclick={() => window.location.reload()}
          >Reload page</Button>
      </div>
    {:else}
      <p class="grid h-full place-items-center p-4 text-sm text-muted-foreground" role="status">
        Loading editor…
      </p>
    {/if}
  </div>
  {#if showError && validatedState.current.error instanceof Error}
    <div class="flex flex-col text-sm" data-testid={TID.errorContainer}>
      <div class="flex items-center justify-between gap-2 bg-slate-900 p-2 text-white">
        <div class="flex w-fit items-center gap-2">
          <ExclamationCircleIcon class="size-6 text-destructive" aria-hidden="true" />
          <div class="flex flex-col">
            <p>Syntax error</p>
            {#if validatedState.current.editorMode === 'code'}
              <p class="text-xs text-white/60" data-testid={TID.aiHelpText}>
                Save the current diagram to your workspace
              </p>
            {/if}
          </div>
        </div>
        {#if validatedState.current.editorMode === 'code'}
          <Button
            variant="accent"
            size="sm"
            data-testid={TID.aiRepairButton}
            href={urls.current.workspaceImport}>
            Save to workspace
          </Button>
        {/if}
      </div>
      <output class="max-h-32 overflow-auto bg-muted p-2" name="mermaid-error" for="editor">
        <pre>{validatedState.current.error?.toString()}</pre>
      </output>
    </div>
  {/if}
  {#if CodeEditor && validatedState.current.editorMode === 'code' && !collaboration?.readOnly}
    <Snippets code={validatedState.current.code} onpick={insertSnippet} />
  {/if}
</div>
