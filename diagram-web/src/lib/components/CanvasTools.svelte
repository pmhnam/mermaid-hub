<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import type { CanvasModel } from '$/visual/canvasModel.svelte';
  import { findHeaderIndex, scanLines } from '$/visual/edit/common';
  import { canStyle, setStyle } from '$/visual/edit/styles';
  import { applyEdits } from '$/visual/edit/textEdits';
  import {
    renameErEntity,
    renameLayoutNode,
    replaceSourceRange,
    themeDocument
  } from '$/visual/documentEdits';
  import { SOURCE_SELECTION_EVENT, type SourceCursor } from '$/util/canvasEvents';
  import ExportDialog from '$/product/ExportDialog.svelte';
  import SqlImportDialog from './SqlImportDialog.svelte';
  import { emptyVisualLayout } from '$/visual/layout';
  import ArrangePanel from './ArrangePanel.svelte';
  import ShortcutsDialog from './canvas/ShortcutsDialog.svelte';
  import ZoomMenu from './canvas/ZoomMenu.svelte';
  import type { PanZoomState } from '$/util/panZoom';
  import { MERMAID_THEMES } from '$/constants';
  import ArrangeIcon from '~icons/material-symbols/auto-awesome-outline-rounded';
  import SnapIcon from '~icons/material-symbols/grid-guides';
  import CommandIcon from '~icons/material-symbols/keyboard-command-key';
  import CloseIcon from '~icons/material-symbols/close-rounded';
  import RedoIcon from '~icons/material-symbols/redo-rounded';
  import SearchIcon from '~icons/material-symbols/search-rounded';
  import PresentIcon from '~icons/material-symbols/slideshow-outline-rounded';
  import UndoIcon from '~icons/material-symbols/undo-rounded';
  let {
    editable,
    model,
    panZoomState
  }: { editable: boolean; model: CanvasModel; panZoomState: PanZoomState } = $props();
  let input: HTMLInputElement | undefined = $state();
  let tools: HTMLElement | undefined = $state();
  let text = $state('');
  let entityName = $state('');
  let working = $state(false);
  let exportOpen = $state(false);
  let importOpen = $state(false);
  const importSchema = async (code: string) => {
    const applied = await model.editDocument({
      code,
      config: '{}',
      resetView: true,
      visualLayout: emptyVisualLayout('dagre')
    });
    if (!applied) throw new Error(model.message);
  };
  let arrangeOpen = $state(false);
  const item = $derived(model.selection[0]);
  const results = $derived(
    model.graph.items
      .filter((entry) =>
        `${entry.label} ${entry.nodeIds.join(' ')}`
          .toLocaleLowerCase()
          .includes(model.query.toLocaleLowerCase())
      )
      .slice(0, 60)
  );
  $effect(() => {
    text = item?.range ? model.code.slice(item.range.start, item.range.end) : '';
    entityName = item?.nodeIds[0] ?? '';
  });
  const open = (panel: 'search' | 'properties' | 'commands') => {
    model.panel = model.panel === panel ? null : panel;
    model.menu = undefined;
  };
  // Panels are also opened from the selection bar and by commands.
  $effect(() => {
    if (!model.panel) return;
    arrangeOpen = false;
    void tick().then(() => input?.focus());
  });
  /** The lists close when the user goes on elsewhere; the properties follow the selection. */
  const closeLists = (event: PointerEvent) => {
    if (model.panel !== 'commands' && model.panel !== 'search') return;
    if (event.target instanceof Node && !tools?.contains(event.target)) model.panel = null;
  };
  const present = async () => {
    model.presenting = !model.presenting;
    if (model.presenting) {
      model.panel = null;
      await model.svg
        ?.closest<HTMLElement>('#view')
        ?.requestFullscreen?.()
        .catch(() => undefined);
    } else if (document.fullscreenElement) await document.exitFullscreen();
    await tick();
    model.camera.resize();
  };
  const apply = async (rename = false) => {
    if (!item) return;
    if (!item?.range && !rename) return;
    working = true;
    const nextName = entityName.trim();
    try {
      const code = rename
        ? renameErEntity(model.code, item.nodeIds[0], nextName)
        : item.range
          ? replaceSourceRange(model.code, item.range.start, item.range.end, text)
          : model.code;
      const applied = await model.editDocument(
        {
          code,
          config: model.config,
          ...(rename
            ? { visualLayout: renameLayoutNode(model.layout, item.nodeIds[0], nextName) }
            : {})
        },
        rename ? { from: item.nodeIds[0], to: nextName } : undefined
      );
      if (applied && rename) model.selected = [nextName];
    } catch (error) {
      model.message = error instanceof Error ? error.message : 'Unable to edit entity';
    } finally {
      working = false;
    }
  };
  const colorSchemas = async () => {
    const groups = new SvelteMap<string, string[]>();
    for (const node of model.graph.nodes) {
      if (!canStyle(node.id)) continue;
      const schema = node.id.includes('.') ? node.id.split('.')[0] : 'default';
      groups.set(schema, [...(groups.get(schema) ?? []), node.id]);
    }
    const palette = ['#dbeafe', '#ede9fe', '#dcfce7', '#fef3c7', '#fce7f3'];
    let { code } = model;
    for (const [index, ids] of [...groups.values()].entries()) {
      const lines = scanLines(code);
      const headerIndex = findHeaderIndex(lines);
      code = applyEdits(
        code,
        setStyle(lines, headerIndex, ids, {
          color: '#0f172a',
          fill: palette[index % palette.length],
          stroke: '#64748b'
        })
      );
    }
    await model.editDocument({ code, config: model.config });
  };
  const commands = $derived([
    {
      label: 'Find in diagram',
      run: () => {
        model.panel = 'search';
        model.query = '';
      }
    },
    { label: 'Fit all', run: () => model.camera.reset() },
    { label: 'Fit selection', run: () => model.camera.fitSelection() },
    { label: 'Zoom to 100%', run: () => model.camera.setPercent(100) },
    { label: 'Focus related tables', run: () => model.focus(1) },
    { label: 'Show all tables', run: () => model.focus(0) },
    { label: 'Go to source', run: () => model.source() },
    {
      label: 'Properties and theme',
      run: () => {
        model.panel = 'properties';
      }
    },
    {
      label: 'Keyboard shortcuts',
      run: () => {
        shortcutsOpen = true;
      }
    },
    {
      label: 'Export diagram',
      run: () => {
        exportOpen = true;
      }
    },
    {
      label: 'Presentation mode',
      run: () => {
        void present();
      }
    },
    ...(editable
      ? [
          { label: 'Undo layout', run: () => model.undo() },
          {
            label: 'Import SQL schema',
            run: () => {
              importOpen = true;
            }
          },
          { label: 'Redo layout', run: () => model.undo(true) },
          { label: 'Reset selected positions', run: () => model.resetPositions() },
          {
            label: 'Use hierarchical layout (Dagre)',
            run: () => {
              void model.changeEngine('dagre');
            }
          },
          {
            label: 'Use adaptive layout (ELK)',
            run: () => {
              void model.changeEngine('elk');
            }
          }
        ]
      : [])
  ]);
  const ARROWS: Record<string, [number, number]> = {
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1]
  };
  let shortcutsOpen = $state(false);
  onMount(() => {
    const keyboard = (event: KeyboardEvent) => {
      const target = event.target as Element | null;
      const typing = Boolean(
        target?.closest('input, textarea, [contenteditable="true"], [role="textbox"]')
      );
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK') {
        event.preventDefault();
        event.stopImmediatePropagation();
        open('commands');
        return;
      }
      if (typing) return;
      if (event.key === 'Escape') {
        arrangeOpen = false;
        model.menu = undefined;
        model.panel = null;
        if (model.presenting) void present();
        else model.select();
      }
      const onCanvas =
        model.svg?.matches(':hover') ||
        model.svg?.contains(document.activeElement) ||
        target?.closest('[data-canvas-tools]');
      if (!onCanvas) return;
      if (event.key === 'F2' && editable && item) {
        event.preventDefault();
        open('properties');
      }
      const command = event.ctrlKey || event.metaKey;
      if (command && event.code === 'KeyZ' && editable) {
        event.preventDefault();
        model.undo(event.shiftKey);
      } else if (command && event.code === 'KeyA' && model.graph.nodes.length) {
        event.preventDefault();
        model.selectAll();
      }
      if (command || event.altKey) return;
      const [x, y] = ARROWS[event.key] ?? [0, 0];
      const step = event.shiftKey ? 20 : 4;
      if ((x || y) && editable && !target?.closest('button, [role="button"]')) {
        if (model.nudge(x * step, y * step)) event.preventDefault();
      } else if (event.key === '?') shortcutsOpen = true;
      else if (event.code === 'KeyH' && !event.shiftKey) model.camera.setPanTool(true);
      else if (event.code === 'KeyV' && !event.shiftKey) model.camera.setPanTool(false);
    };
    const source = (event: Event) => model.fromSource((event as CustomEvent<SourceCursor>).detail);
    const fullscreen = () => {
      if (!document.fullscreenElement) model.presenting = false;
    };
    const locate = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const match = model.graph.nodes.find((node) => node.id === id);
      if (match) model.locate(match);
      else model.message = 'This entity is no longer in the diagram.';
    };
    const layout = (event: Event) => {
      const engine = (event as CustomEvent<string>).detail;
      if (!editable || (engine !== 'elk' && engine !== 'dagre')) return;
      event.preventDefault();
      void model.changeEngine(engine);
    };
    window.addEventListener('keydown', keyboard, true);
    window.addEventListener(SOURCE_SELECTION_EVENT, source);
    window.addEventListener('mermaid-locate-node', locate);
    window.addEventListener('mermaid-change-layout', layout);
    document.addEventListener('fullscreenchange', fullscreen);
    return () => {
      window.removeEventListener('keydown', keyboard, true);
      window.removeEventListener(SOURCE_SELECTION_EVENT, source);
      window.removeEventListener('mermaid-locate-node', locate);
      window.removeEventListener('mermaid-change-layout', layout);
      document.removeEventListener('fullscreenchange', fullscreen);
    };
  });
</script>

<!-- Before the canvas, which keeps presses to itself. -->
<svelte:window onpointerdowncapture={closeLists} />

<div bind:this={tools} data-canvas-tools class="relative text-sm">
  <div
    data-canvas-chrome
    class="canvas-bar flex items-center gap-0.5 p-1"
    role="toolbar"
    aria-label="Diagram tools">
    {#if editable && !model.presenting}
      <button
        class="canvas-button canvas-tip"
        disabled={!model.canUndo}
        data-tip="Undo (Ctrl/⌘ Z)"
        data-tip-side="top"
        aria-label="Undo layout"
        onclick={() => model.undo()}><UndoIcon class="size-5" /></button>
      <button
        class="canvas-button canvas-tip"
        disabled={!model.canRedo}
        data-tip="Redo (Ctrl/⌘ Shift Z)"
        data-tip-side="top"
        aria-label="Redo layout"
        onclick={() => model.undo(true)}><RedoIcon class="size-5" /></button>
      <span class="mx-0.5 h-5 w-px bg-[var(--canvas-bar-border)]"></span>
    {/if}
    {#if !model.presenting}
      <button
        class="canvas-button canvas-tip"
        data-tip="Find in diagram"
        data-tip-side="top"
        aria-label="Find in diagram"
        aria-expanded={model.panel === 'search'}
        onclick={() => open('search')}><SearchIcon class="size-5" /></button>
      <button
        class="canvas-button canvas-tip"
        data-tip="Commands (Ctrl/⌘ K)"
        data-tip-side="top"
        aria-label="Commands"
        aria-expanded={model.panel === 'commands'}
        onclick={() => open('commands')}><CommandIcon class="size-[18px]" /></button>
    {/if}
    {#if editable && !model.presenting}
      <button
        class="canvas-button canvas-tip"
        data-tip={model.snap
          ? 'Snap to grid while dragging: on'
          : 'Snap to grid while dragging: off'}
        data-tip-side="top"
        aria-label="Snap"
        aria-pressed={model.snap}
        onclick={() => (model.snap = !model.snap)}><SnapIcon class="size-5" /></button>
      {#if model.type.startsWith('er')}<button
          class="canvas-button canvas-tip"
          data-tip="Arrange tables with AI"
          data-tip-side="top"
          aria-expanded={arrangeOpen}
          onclick={() => {
            arrangeOpen = !arrangeOpen;
            model.panel = null;
          }}
          ><ArrangeIcon class="size-[18px]" /><span class="sr-only @min-[80rem]:not-sr-only"
            >AI Arrange</span
          ></button
        >{/if}
    {/if}
    {#if !model.presenting}<ZoomMenu {panZoomState} />{/if}
    <button
      class="canvas-button canvas-tip"
      data-tip={model.presenting ? 'Exit presentation (Esc)' : 'Present'}
      data-tip-side="top"
      aria-label={model.presenting ? 'Exit presentation' : 'Present'}
      onclick={present}
      ><PresentIcon class="size-5" />{#if model.presenting}Exit{/if}</button>
  </div>
  <div class="absolute bottom-full left-0 z-10 mb-2 w-[min(20rem,calc(100cqw-1.5rem))]">
    {#if model.panel}
      <section
        class="canvas-panel thin-scroll max-h-[min(65cqh,32rem)] w-72 max-w-full space-y-2 overflow-auto p-3"
        aria-label={model.panel === 'properties'
          ? 'Selection properties'
          : model.panel === 'commands'
            ? 'Commands'
            : 'Diagram search'}>
        <div class="flex items-center justify-between">
          <strong
            >{model.panel === 'properties'
              ? 'Properties'
              : model.panel === 'commands'
                ? 'Commands'
                : 'Explore diagram'}</strong
          ><button
            class="canvas-button -my-1 -mr-1"
            aria-label="Close canvas panel"
            onclick={() => (model.panel = null)}><CloseIcon class="size-[18px]" /></button>
        </div>
        {#if model.panel !== 'properties'}
          <input
            bind:this={input}
            bind:value={model.query}
            aria-label="Search diagram or command"
            placeholder={model.panel === 'commands'
              ? 'Type a command…'
              : 'Table, field, relationship…'}
            class="h-10 w-full rounded-lg border-2 border-[var(--canvas-pill-active)] bg-transparent px-3 text-sm outline-none focus:border-[var(--canvas-teal)]"
            onkeydown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                event.currentTarget.parentElement
                  ?.querySelector<HTMLButtonElement>('[data-result]')
                  ?.focus();
              }
              if (event.key === 'Escape') model.panel = null;
            }} />
          {#if model.panel === 'commands'}
            {#each commands.filter((command) => command.label
                .toLowerCase()
                .includes(model.query.toLowerCase())) as command (command.label)}<button
                data-result
                class="result"
                onclick={() => {
                  model.panel = null;
                  command.run();
                }}>{command.label}</button
              >{/each}
            {#if model.query.trim()}{#each results.slice(0, 15) as result (result.id)}<button
                  data-result
                  class="result"
                  onclick={() => {
                    model.locate(result);
                    model.panel = null;
                  }}>Find {result.label}</button
                >{/each}{/if}
          {:else}
            <p class="text-xs text-muted-foreground">
              {model.graph.nodes.length} tables/nodes · {model.graph.edges.length} relationships
            </p>
            {#each results as result (result.id)}<button
                data-result
                class="result"
                aria-label={`Find ${result.label}`}
                onclick={() => model.locate(result)}
                ><span class="block truncate">{result.label}</span><span
                  class="text-xs text-muted-foreground"
                  >{result.kind}{result.kind === 'field' ? ` · ${result.nodeIds[0]}` : ''}</span
                ></button
              >{:else}<p class="p-2 text-muted-foreground">No matches.</p>{/each}
            {#if results.length === 60}<p class="text-xs text-muted-foreground">
                Showing first 60 matches. Refine your search.
              </p>{/if}
          {/if}
        {:else}
          {#if item}
            <p class="break-words font-medium">{item.label}</p>
            {#if editable && model.type.startsWith('er') && item.kind === 'node'}
              <label class="block text-xs"
                >Entity name<input
                  class="mt-1 w-full rounded border bg-background p-2"
                  bind:value={entityName} /></label>
              <button class="tool" disabled={working} onclick={() => apply(true)}
                >Rename entity</button>
            {/if}
            {#if item.range}<label class="block text-xs"
                >Source for selection<textarea
                  class="mt-1 h-24 w-full rounded border bg-background p-2 font-mono"
                  bind:value={text}
                  readonly={!editable}></textarea
                ></label
              >{/if}
            {#if editable && item.range}<button
                class="tool"
                disabled={working}
                onclick={() => apply()}>Apply source edit</button
              >{/if}
            <button class="tool" onclick={() => model.source()}>Go to source</button>
          {:else}<p class="text-muted-foreground">Select an entity or relationship.</p>{/if}
          {#if editable}<label class="block text-xs"
              >Diagram theme<select
                class="mt-1 w-full rounded border bg-background p-2"
                aria-label="Diagram theme"
                onchange={(event) => {
                  void model.editDocument(
                    themeDocument(
                      { code: model.code, config: model.config },
                      event.currentTarget.value as (typeof MERMAID_THEMES)[number]
                    )
                  );
                }}
                ><option value="" disabled selected>Choose theme</option
                >{#each MERMAID_THEMES as theme (theme)}<option value={theme}>{theme}</option
                  >{/each}</select
              ></label
            >{/if}
          {#if editable && model.type.startsWith('er')}<button class="tool" onclick={colorSchemas}
              >Color by schema</button
            >{/if}
        {/if}
      </section>
    {/if}
    {#if arrangeOpen && editable && model.type.startsWith('er')}
      <ArrangePanel {model} close={() => (arrangeOpen = false)} />
    {/if}
  </div>
</div>
<ShortcutsDialog bind:open={shortcutsOpen} />
<ExportDialog
  visualLayout={model.layout}
  code={model.code}
  config={model.config}
  bind:open={exportOpen}
  svgElement={model.svg ?? null}
  getSvgElement={() => model.svg ?? null}
  title="Diagram" />
<SqlImportDialog bind:open={importOpen} onImport={importSchema} replacesCurrent />

<style>
  .tool {
    border-radius: 0.25rem;
    padding: 0.35rem 0.5rem;
    font-size: 0.75rem;
  }
  .tool:hover,
  .result:hover {
    background: var(--canvas-bar-hover);
  }
  .tool:disabled {
    opacity: 0.35;
  }
  .result {
    display: block;
    width: 100%;
    text-align: left;
    padding: 0.45rem 0.5rem;
    border-radius: 0.5rem;
  }
</style>
