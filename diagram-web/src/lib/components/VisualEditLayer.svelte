<script lang="ts">
  /**
   * Editing directly on the diagram: selection, floating toolbar, inline text
   * editing, connect mode and the add-element palette.
   *
   * The layer knows nothing about a particular diagram type. The adapter tags the
   * rendered SVG with `data-ve-kind` / `data-ve-id` (and optionally `data-ve-part`),
   * describes what can be done with an element and turns each operation into text
   * edits (see `$/visual/edit`). The edited code then goes through the canvas
   * model, so validation, undo and collaboration work as for any other edit.
   */
  import type { SourceRange } from '$/types';
  import { elementBounds } from '$/visual/canvasGraph';
  import type { CanvasModel } from '$/visual/canvasModel.svelte';
  import { renameLayoutNode } from '$/visual/documentEdits';
  import { adapterFor } from '$/visual/edit';
  import { applyEdits, EditError } from '$/visual/edit/textEdits';
  import type {
    ConnectMode,
    EditAction,
    EditIcon,
    EditOp,
    EditResult,
    ElementRef
  } from '$/visual/edit/types';
  import { onMount, tick, untrack } from 'svelte';
  import ShapeIcon from '~icons/material-symbols/category-outline';
  import CheckIcon from '~icons/material-symbols/check';
  import CircleIcon from '~icons/material-symbols/circle-outline';
  import CodeIcon from '~icons/material-symbols/code';
  import CopyIcon from '~icons/material-symbols/content-copy-outline';
  import RectangleIcon from '~icons/material-symbols/crop-16-9';
  import DeleteIcon from '~icons/material-symbols/delete-outline';
  import FunctionIcon from '~icons/material-symbols/function';
  import KeyIcon from '~icons/material-symbols/key-outline';
  import PersonIcon from '~icons/material-symbols/person-outline';
  import PlayIcon from '~icons/material-symbols/play-arrow-outline';
  import AddIcon from '~icons/material-symbols/add';
  import ReplayIcon from '~icons/material-symbols/replay';
  import NoteIcon from '~icons/material-symbols/sticky-note-2-outline';
  import StopIcon from '~icons/material-symbols/stop-outline';
  import SwapIcon from '~icons/material-symbols/swap-horiz';
  import TableIcon from '~icons/material-symbols/table-chart-outline';
  import TextIcon from '~icons/material-symbols/text-fields';
  import LineIcon from '~icons/material-symbols/timeline';
  import ConnectIcon from '~icons/material-symbols/trending-flat';
  import DiamondIcon from '~icons/mdi/rhombus-outline';

  let {
    model,
    root,
    enabled,
    locked = false,
    onSourceSelect
  }: {
    /** False for viewers: the layer then shows nothing and changes nothing. */
    enabled: boolean;
    /** True while the code has a syntax error: the drawing no longer matches the code. */
    locked?: boolean;
    model: CanvasModel;
    onSourceSelect?: (range: SourceRange) => void;
    /** Element that contains the diagram SVG. */
    root?: HTMLElement;
  } = $props();

  interface Rect {
    height: number;
    left: number;
    top: number;
    width: number;
  }
  interface Editing {
    allowEmpty: boolean;
    initial: string;
    op: (value: string) => EditOp;
    part?: string;
    placeholder: string;
    rect: Rect;
    value: string;
  }

  const icons: Record<EditIcon, typeof AddIcon> = {
    add: AddIcon,
    circle: CircleIcon,
    connect: ConnectIcon,
    copy: CopyIcon,
    delete: DeleteIcon,
    diamond: DiamondIcon,
    function: FunctionIcon,
    key: KeyIcon,
    line: LineIcon,
    note: NoteIcon,
    person: PersonIcon,
    play: PlayIcon,
    rectangle: RectangleIcon,
    replay: ReplayIcon,
    shape: ShapeIcon,
    stop: StopIcon,
    swap: SwapIcon,
    table: TableIcon,
    text: TextIcon
  };

  let layer: HTMLDivElement | undefined = $state();
  let toolbar: HTMLDivElement | undefined = $state();
  let input: HTMLInputElement | undefined = $state();

  let selection = $state.raw<ElementRef | null>(null);
  let part = $state<string | null>(null);
  let box = $state.raw<Rect | null>(null);
  let anchorBox = $state.raw<Rect | null>(null);
  /** Lines are highlighted themselves; a box around a long diagonal line says little. */
  let outlined = $state(true);
  let editing = $state<Editing | null>(null);
  let connecting = $state.raw<(ConnectMode & { id: string }) | null>(null);
  let openMenu = $state<string | null>(null);
  let toolbarWidth = $state(240);
  let layerSize = $state.raw({ height: 0, width: 0 });
  /** Bottom-right corner of the canvas tools, which sit on top of this layer. */
  let covered = $state.raw({ bottom: 0, right: 0 });
  /** The drawing currently on screen, with the model of the code it was drawn from. */
  let bound = $state.raw<{ parsed: unknown; source: string; svg: SVGSVGElement } | null>(null);

  let pending:
    { deadline: number; editText: boolean; from?: SVGSVGElement; target: ElementRef } | undefined;
  // Which drawn copy of the selected element the selection box follows (see primaryElement).
  let anchorIndex: number | undefined;
  let revealIn = 0;
  // What the last press landed on. The canvas captures the pointer for its
  // marquee selection, which retargets the click that follows to the whole SVG.
  let down: { hit?: Element; x: number; y: number } | undefined;
  let committing = false;
  let busy = false;

  const adapter = $derived(enabled ? adapterFor(model.type) : undefined);
  const paletteItems = $derived(adapter && bound ? adapter.palette(bound.parsed) : []);
  const description = $derived(
    selection && adapter && bound ? adapter.describe(selection, bound.parsed, part) : null
  );

  $effect(() => {
    const svg = model.svg;
    const current = adapter;
    untrack(() => {
      if (!svg?.isConnected || !current) {
        bound = null;
        return;
      }
      if (bound?.svg === svg) return;
      // A new drawing was just attached, so `model.code` is the code it shows.
      const source = model.code;
      const parsed = current.parse(source);
      if (svg.dataset.veBound !== current.kind) {
        current.bind(svg, parsed);
        svg.dataset.veBound = current.kind;
      }
      bound = { parsed, source, svg };
    });
  });

  // ---------------------------------------------------------------------------
  // Geometry
  // ---------------------------------------------------------------------------

  const elementsOf = (target: ElementRef): Element[] =>
    bound
      ? [...bound.svg.querySelectorAll('[data-ve-kind]')].filter(
          (element) =>
            element.getAttribute('data-ve-kind') === target.kind &&
            element.getAttribute('data-ve-id') === target.id
        )
      : [];

  const visibleOf = (target: ElementRef): Element[] =>
    elementsOf(target).filter((element) => !element.hasAttribute('data-ve-hit'));

  /**
   * The element the selection box hugs. One model element can be drawn several
   * times (a sequence participant has a top and a bottom box): prefer the one the
   * user clicked, otherwise the topmost one.
   */
  const primaryElement = (target: ElementRef): Element | undefined => {
    const visible = visibleOf(target);
    if (!visible.length) return elementsOf(target)[0];
    if (target === selection && anchorIndex !== undefined && visible[anchorIndex])
      return visible[anchorIndex];
    return visible.reduce((best, element) =>
      element.getBoundingClientRect().top < best.getBoundingClientRect().top ? element : best
    );
  };

  const relativeRect = (element: Element): Rect => {
    const rect = element.getBoundingClientRect();
    const origin = layer?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return {
      height: rect.height,
      left: rect.left - origin.left,
      top: rect.top - origin.top,
      width: rect.width
    };
  };

  /**
   * Box around an element. An element drawn as separate pieces that each carry
   * their own part name (the cells of a table row) is boxed as a whole.
   */
  const rectOf = (target: ElementRef): Rect | undefined => {
    const visible = visibleOf(target);
    if (!visible.some((element) => element.hasAttribute('data-ve-part'))) {
      const element = primaryElement(target);
      return element ? relativeRect(element) : undefined;
    }
    const rects = visible.map(relativeRect).filter((rect) => rect.width > 0 || rect.height > 0);
    if (!rects.length) return;
    const left = Math.min(...rects.map((rect) => rect.left));
    const top = Math.min(...rects.map((rect) => rect.top));
    return {
      height: Math.max(...rects.map((rect) => rect.top + rect.height)) - top,
      left,
      top,
      width: Math.max(...rects.map((rect) => rect.left + rect.width)) - left
    };
  };

  const partElement = (target: ElementRef, name: string | undefined): Element | undefined => {
    if (!name) return;
    const visible = visibleOf(target);
    const own = visible.find((element) => element.getAttribute('data-ve-part') === name);
    if (own) return own;
    const element = primaryElement(target);
    return [...(element?.querySelectorAll(`[data-ve-part="${name}"]`) ?? [])].find(
      (candidate) => candidate.closest('[data-ve-kind]') === element
    );
  };

  const sameRect = (a: Rect | null | undefined, b: Rect | null | undefined): boolean =>
    !a || !b
      ? !a && !b
      : Math.abs(a.left - b.left) <= 0.5 &&
        Math.abs(a.top - b.top) <= 0.5 &&
        Math.abs(a.width - b.width) <= 0.5 &&
        Math.abs(a.height - b.height) <= 0.5;

  /** Bring an element created by an edit into view when it landed outside the visible area. */
  const reveal = (target: ElementRef): void => {
    const rect = rectOf(target);
    const element = primaryElement(target);
    const viewport = model.camera.viewport();
    if (!rect || !layer || !viewport || !(element instanceof SVGGraphicsElement)) return;
    const margin = { bottom: 56, left: 72, right: 32, top: 16 };
    // The canvas tools grow with the selection and would hide what was just added under them.
    const hidden = rect.top < covered.bottom + 8 && rect.left < covered.right + 8;
    if (
      !hidden &&
      rect.left >= margin.left &&
      rect.top >= margin.top &&
      rect.left + rect.width <= layer.clientWidth - margin.right &&
      rect.top + rect.height <= layer.clientHeight - margin.bottom
    )
      return;
    const bounds = elementBounds(element, viewport);
    model.camera.centerOn(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  };

  // Parts of a bigger element (a column, a class member) hang the toolbar on
  // their container, so it does not cover the neighbouring rows.
  const toolbarStyle = $derived.by(() => {
    const around = anchorBox ?? box;
    if (!around) return '';
    const half = toolbarWidth / 2;
    const center = around.left + around.width / 2;
    const left = Math.max(half + 8, Math.min(center, layerSize.width - half - 8));
    const above = around.top - 52;
    const free = above >= 8 && (above >= covered.bottom + 4 || left - half >= covered.right + 4);
    const top = free ? above : Math.min(around.top + around.height + 44, layerSize.height - 48);
    return `left:${left}px;top:${top}px`;
  });

  const inputStyle = $derived.by(() => {
    if (!editing) return '';
    const { rect } = editing;
    const width = Math.max(140, Math.min(rect.width + 24, 360));
    return `left:${rect.left + rect.width / 2 - width / 2}px;top:${rect.top + rect.height / 2 - 15}px;width:${width}px`;
  });

  const frame = (): void => {
    if (!layer) return;
    if (pending) {
      const { editText, from, target } = pending;
      if (
        bound &&
        bound.svg !== from &&
        adapter?.describe(target, bound.parsed, null) &&
        primaryElement(target)
      ) {
        pending = undefined;
        select(target);
        // Keep the canvas tools (fit, related, properties) on the same element.
        model.select(
          elementsOf(target)
            .map((element) => element.closest<SVGElement>('[data-canvas-id]')?.dataset.canvasId)
            .find(Boolean)
        );
        revealIn = 3;
        if (editText) void tick().then(() => startEdit());
      } else if (Date.now() > pending.deadline) pending = undefined;
    }

    if (!selection) return;
    const next = rectOf(selection);
    if (!next) {
      if (box) box = null;
      return;
    }
    if (revealIn > 0 && --revealIn === 0) reveal(selection);
    if (editing) {
      // Follow the text being edited: the diagram may still be settling (re-layout, pan/zoom).
      const element = partElement(selection, editing.part);
      const rect = element ? relativeRect(element) : next;
      if (!sameRect(editing.rect, rect)) editing.rect = rect;
    }
    if (!sameRect(box, next)) box = next;
    const line = /^(path|line)$/.test(primaryElement(selection)?.localName ?? '');
    if (outlined === line) outlined = !line;
    const anchor = description?.anchor ? (rectOf(description.anchor) ?? null) : null;
    if (!sameRect(anchorBox, anchor)) anchorBox = anchor;
    if (layer.clientWidth !== layerSize.width || layer.clientHeight !== layerSize.height)
      layerSize = { height: layer.clientHeight, width: layer.clientWidth };
    if (toolbar && Math.abs(toolbar.offsetWidth - toolbarWidth) > 1)
      toolbarWidth = toolbar.offsetWidth;
    const tools = layer.parentElement?.querySelector('[data-canvas-tools]');
    const toolsRect = tools ? relativeRect(tools) : undefined;
    const bottom = toolsRect ? toolsRect.top + toolsRect.height : 0;
    const right = toolsRect ? toolsRect.left + toolsRect.width : 0;
    if (Math.abs(bottom - covered.bottom) > 1 || Math.abs(right - covered.right) > 1)
      covered = { bottom, right };
  };

  // ---------------------------------------------------------------------------
  // Selection
  // ---------------------------------------------------------------------------

  const visibleIndex = (target: ElementRef, element: Element): number | undefined => {
    if (element.hasAttribute('data-ve-hit')) return;
    const index = visibleOf(target).indexOf(element);
    return index === -1 ? undefined : index;
  };

  const select = (target?: ElementRef, partName?: string | null, element?: Element): void => {
    selection = target ? { id: target.id, kind: target.kind } : null;
    anchorIndex = target && element ? visibleIndex(target, element) : undefined;
    part = partName ?? null;
    box = null;
    anchorBox = null;
    editing = null;
    openMenu = null;
  };

  const clearSelection = (): void => {
    select();
    connecting = null;
  };

  const hitOf = (event: Event): Element | undefined => {
    const own = event.target instanceof Element ? event.target : undefined;
    return own?.closest('[data-ve-kind]') ? own : (down?.hit ?? own);
  };

  const targetFromEvent = (event: Event): (ElementRef & { element: Element }) | undefined => {
    const element = hitOf(event)?.closest('[data-ve-kind]');
    const kind = element?.getAttribute('data-ve-kind');
    const id = element?.getAttribute('data-ve-id');
    if (!element || !kind || id === null || id === undefined || !bound?.svg.contains(element))
      return;
    return { element, id, kind };
  };

  /** Which named part of the element was hit (falls back to the horizontally nearest one). */
  const partFromEvent = (event: MouseEvent, element: Element): string | null => {
    const direct = hitOf(event)?.closest('[data-ve-part]');
    if (direct && direct.closest('[data-ve-kind]') === element)
      return direct.getAttribute('data-ve-part');
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const candidate of element.querySelectorAll('[data-ve-part]')) {
      if (candidate.closest('[data-ve-kind]') !== element) continue;
      const rect = candidate.getBoundingClientRect();
      const distance =
        event.clientX < rect.left
          ? rect.left - event.clientX
          : event.clientX > rect.right
            ? event.clientX - rect.right
            : 0;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = candidate.getAttribute('data-ve-part');
      }
    }
    return best;
  };

  const onPointerDown = (event: PointerEvent): void => {
    down = {
      hit: event.target instanceof Element ? event.target : undefined,
      x: event.clientX,
      y: event.clientY
    };
    // Pan/zoom swallows the press, so the code editor would keep the focus and
    // Delete or typed keys would edit the code while an element is selected here.
    const active = document.activeElement;
    if (adapter && active instanceof HTMLElement && active.closest('.monaco-editor, .cm-editor'))
      active.blur();
  };

  const onClick = (event: MouseEvent): void => {
    if (!adapter || model.camera.isSpacePanning) return;
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
    const target = targetFromEvent(event);

    if (connecting) {
      const mode = connecting;
      connecting = null;
      if (target && mode.kinds.includes(target.kind))
        void run(mode.op({ id: target.id, kind: target.kind }));
      return;
    }
    if (!target) {
      clearSelection();
      return;
    }
    const same = selection?.kind === target.kind && selection.id === target.id;
    const partName = partFromEvent(event, target.element);
    if (!same || partName !== part) select(target, partName, target.element);
    // Same element, other copy of it (e.g. the bottom participant box): move the box there.
    else anchorIndex = visibleIndex(target, target.element) ?? anchorIndex;
  };

  const onDoubleClick = (event: MouseEvent): void => {
    if (!adapter || locked || model.camera.isSpacePanning) return;
    const target = targetFromEvent(event);
    if (!target) return;
    select(target, partFromEvent(event, target.element), target.element);
    if (!description?.text) return;
    // Editing the text replaces "open the source" for elements that can be edited here.
    event.stopPropagation();
    event.preventDefault();
    void tick().then(() => startEdit());
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!adapter) return;
    const target = event.target instanceof Element ? event.target : null;
    const typing = Boolean(
      target?.closest(
        'input, textarea, select, [contenteditable="true"], [role="textbox"], [role="dialog"], .monaco-editor, .cm-editor'
      )
    );
    if (event.key === 'Escape') {
      openMenu = null;
      if (connecting) connecting = null;
      else if (!typing) clearSelection();
      return;
    }
    if (typing || !description || event.defaultPrevented) return;
    // Handles of a relationship line take Delete for themselves.
    if (target?.closest('[data-canvas-overlay]')) return;

    if (event.key === 'Delete' || event.key === 'Backspace') {
      const remove = description.actions.find((action) => action.id === 'delete');
      if (remove?.op) {
        event.preventDefault();
        void run(remove.op);
      }
    } else if (event.key === 'Enter' && description.text && !target?.closest('button, a')) {
      event.preventDefault();
      startEdit();
    }
  };

  // ---------------------------------------------------------------------------
  // Operations
  // ---------------------------------------------------------------------------

  const run = async (op: EditOp | undefined): Promise<void> => {
    if (!op || !adapter || !bound || busy) return;
    openMenu = null;
    if (locked) {
      model.message = 'Fix the syntax error in the code to keep editing on the diagram.';
      return;
    }
    // The drawing is about to be replaced; its elements no longer match the code.
    if (bound.source !== model.code) return;

    let result: EditResult;
    try {
      result = adapter.apply(bound.source, bound.parsed, op);
    } catch (error) {
      if (!(error instanceof EditError)) console.error('Visual edit failed', error);
      model.message =
        error instanceof EditError
          ? error.message
          : 'Could not apply this change. Edit the code instead.';
      return;
    }

    const from = bound.svg;
    if (result.edits.length) {
      busy = true;
      const applied = await model
        .editDocument({
          code: applyEdits(bound.source, result.edits),
          config: model.config,
          ...(result.rename
            ? {
                visualLayout: renameLayoutNode(model.layout, result.rename.from, result.rename.to)
              }
            : {})
        })
        .finally(() => {
          busy = false;
        });
      if (!applied) return;
      model.message = '';
    }

    if (result.select === null) clearSelection();
    else if (result.select) {
      select();
      pending = {
        deadline: Date.now() + 4000,
        editText: Boolean(result.editText),
        from: result.edits.length ? from : undefined,
        target: result.select
      };
    }
  };

  const onAction = (action: EditAction): void => {
    if (action.menu) {
      openMenu = openMenu === action.id ? null : action.id;
      return;
    }
    openMenu = null;
    if (action.connect) {
      connecting = connecting?.id === action.id ? null : { id: action.id, ...action.connect };
      return;
    }
    if (action.editPart) {
      part = action.editPart;
      void tick().then(() => startEdit());
      return;
    }
    if (action.editText) {
      startEdit();
      return;
    }
    void run(action.op);
  };

  const showInCode = (): void => {
    if (description?.range && bound)
      onSourceSelect?.({ ...description.range, sourceCode: bound.source });
  };

  // ---------------------------------------------------------------------------
  // Inline text editing
  // ---------------------------------------------------------------------------

  const startEdit = (): void => {
    const text = description?.text;
    if (!text || !selection || locked) return;
    const rect = partElement(selection, text.part);
    const fallback = rectOf(selection);
    if (!rect && !fallback) return;
    committing = false;
    openMenu = null;
    editing = {
      allowEmpty: Boolean(text.allowEmpty),
      initial: text.value,
      op: text.op,
      part: text.part,
      placeholder: text.placeholder ?? '',
      rect: (rect ? relativeRect(rect) : fallback) as Rect,
      value: text.value
    };
    void tick().then(() => {
      input?.focus({ preventScroll: true });
      input?.select();
    });
  };

  const commitEdit = (): void => {
    if (!editing || committing) return;
    committing = true;
    const { allowEmpty, initial, op, value } = editing;
    editing = null;
    const next = value.trim();
    if (next === initial.trim() || (!next && !allowEmpty)) return;
    void run(op(next));
  };

  const cancelEdit = (): void => {
    committing = true;
    editing = null;
  };

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  $effect(() => {
    const element = root;
    if (!element) return;
    element.addEventListener('pointerdown', onPointerDown, true);
    element.addEventListener('click', onClick);
    element.addEventListener('dblclick', onDoubleClick);
    return () => {
      element.removeEventListener('pointerdown', onPointerDown, true);
      element.removeEventListener('click', onClick);
      element.removeEventListener('dblclick', onDoubleClick);
    };
  });

  $effect(() => {
    const target = selection;
    const svg = bound?.svg;
    if (!target || !svg) return;
    const elements = untrack(() => visibleOf(target));
    for (const element of elements) element.setAttribute('data-ve-selected', '');
    return () => {
      for (const element of elements) element.removeAttribute('data-ve-selected');
    };
  });

  // The selected element disappeared from the model (deleted here, in the code, or by a collaborator).
  $effect(() => {
    if (selection && bound && !description) untrack(clearSelection);
  });

  $effect(() => {
    if (!adapter)
      untrack(() => {
        clearSelection();
        pending = undefined;
      });
  });

  onMount(() => {
    let request = requestAnimationFrame(function loop() {
      request = requestAnimationFrame(loop);
      frame();
    });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(request);
      window.removeEventListener('keydown', onKeyDown);
    };
  });
</script>

{#snippet actionIcon(action: EditAction)}
  {#if action.text}
    <span class="px-0.5 text-[11px] font-bold">{action.text}</span>
  {:else if action.icon}
    {@const Icon = icons[action.icon]}
    <Icon class="size-[18px]" />
  {/if}
{/snippet}

{#if adapter && bound}
  <div
    bind:this={layer}
    data-visual-edit
    class="pointer-events-none absolute inset-0 z-20 overflow-hidden text-sm">
    {#if paletteItems.length && !model.presenting}
      <div
        class="pointer-events-auto absolute top-1/2 left-3 flex -translate-y-1/2 flex-col gap-0.5 rounded-lg border bg-background/95 p-1 shadow-md"
        role="toolbar"
        aria-label="Add to diagram">
        {#each paletteItems as item (item.id)}
          {@const Icon = icons[item.icon]}
          <button
            class="ve-button"
            title={item.label}
            aria-label={item.label}
            disabled={locked}
            onclick={() => run(item.op)}><Icon class="size-5" /></button>
        {/each}
      </div>
    {/if}

    {#if connecting}
      <div
        class="absolute top-16 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-sky-600 px-3 py-1.5 text-xs whitespace-nowrap text-white shadow"
        role="status">
        <ConnectIcon class="size-4" />{connecting.hint} · Esc to cancel
      </div>
    {/if}

    {#if description && box && !model.presenting}
      <div
        class={['absolute rounded border-2 border-sky-600', !outlined && 'hidden']}
        style:left={`${box.left - 4}px`}
        style:top={`${box.top - 4}px`}
        style:width={`${box.width + 8}px`}
        style:height={`${box.height + 8}px`}>
      </div>

      {#if !editing}
        <div
          bind:this={toolbar}
          class="pointer-events-auto absolute z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border bg-background p-1 whitespace-nowrap shadow-lg"
          style={toolbarStyle}
          role="toolbar"
          aria-label={`${description.title} tools`}>
          {#each description.actions as action (action.id)}
            <div class="relative">
              <button
                class="ve-button"
                title={action.label}
                aria-label={action.label}
                aria-pressed={action.active || connecting?.id === action.id ? true : undefined}
                aria-haspopup={action.menu ? 'menu' : undefined}
                aria-expanded={action.menu ? openMenu === action.id : undefined}
                disabled={locked || action.disabled}
                onclick={() => onAction(action)}>{@render actionIcon(action)}</button>
              {#if action.menu && openMenu === action.id}
                <div
                  class="absolute top-full left-1/2 z-10 mt-1.5 min-w-44 -translate-x-1/2 rounded-lg border bg-background p-1 shadow-lg"
                  role="menu">
                  {#each action.menu as option (option.label)}
                    <button
                      class="flex w-full items-center justify-between gap-3 rounded px-2 py-1.5 text-left text-xs hover:bg-muted"
                      role="menuitemradio"
                      aria-checked={Boolean(option.active)}
                      onclick={() => run(option.op)}
                      >{option.label}{#if option.active}<CheckIcon
                          class="size-4 text-sky-600" />{/if}</button>
                  {/each}
                </div>
              {/if}
            </div>
          {/each}
          {#if description.range && onSourceSelect}
            <span class="mx-0.5 h-5 w-px bg-border"></span>
            <button
              class="ve-button"
              title="Show in code"
              aria-label="Show in code"
              onclick={showInCode}><CodeIcon class="size-[18px]" /></button>
          {/if}
        </div>

        {#if description.quickAdd && !connecting && !locked}
          <button
            class="pointer-events-auto absolute grid size-6 -translate-x-1/2 place-items-center rounded-full bg-sky-600 text-white shadow hover:bg-sky-700"
            style:left={`${box.left + box.width / 2}px`}
            style:top={`${box.top + box.height + 8}px`}
            title={description.quickAdd.label}
            aria-label={description.quickAdd.label}
            onclick={() => run(description.quickAdd?.op)}><AddIcon class="size-4" /></button>
        {/if}
      {/if}
    {/if}

    {#if editing}
      <input
        bind:this={input}
        bind:value={editing.value}
        class="pointer-events-auto absolute h-[30px] rounded border-2 border-sky-600 bg-background px-2 text-center text-sm text-foreground shadow-md outline-none"
        style={inputStyle}
        placeholder={editing.placeholder}
        aria-label={description ? `${description.title} text` : 'Text'}
        spellcheck="false"
        onkeydown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commitEdit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            cancelEdit();
          }
        }}
        onblur={commitEdit} />
    {/if}
  </div>
{/if}

<style>
  .ve-button {
    display: grid;
    min-width: 1.875rem;
    height: 1.875rem;
    place-items: center;
    border-radius: 0.375rem;
    padding: 0 0.25rem;
  }
  .ve-button:hover:not(:disabled) {
    background: var(--muted);
  }
  .ve-button[aria-pressed='true'] {
    background: color-mix(in srgb, #0284c7 16%, transparent);
    color: #0369a1;
  }
  .ve-button:disabled {
    opacity: 0.4;
  }
</style>
