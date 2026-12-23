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
  import type { CanvasModel, FlowDirection } from '$/visual/canvasModel.svelte';
  import { renameLayoutNode } from '$/visual/documentEdits';
  import { applyVisualLayout } from '$/visual/drag';
  import { previewUpdates } from '$/util/previewUpdates.svelte';
  import { adapterFor } from '$/visual/edit';
  import { taggedElements } from '$/visual/edit/tagged';
  import { applyEdits, EditError } from '$/visual/edit/textEdits';
  import type {
    ConnectMode,
    EditAction,
    EditOp,
    EditResult,
    ElementRef
  } from '$/visual/edit/types';
  import { emptyVisualLayout, isVisualLayoutSupported, type VisualLayout } from '$/visual/layout';
  import { onMount, tick, untrack } from 'svelte';
  import AddIcon from '~icons/material-symbols/add';
  import CheckIcon from '~icons/material-symbols/check';
  import CodeIcon from '~icons/material-symbols/code';
  import ConnectIcon from '~icons/material-symbols/trending-flat';
  import EditGlyph from './canvas/EditGlyph.svelte';
  import ImagePicker from './canvas/ImagePicker.svelte';
  import InsertToolbar from './canvas/InsertToolbar.svelte';
  import LinkGlyph from './canvas/LinkGlyph.svelte';
  import PictureSize from './canvas/PictureSize.svelte';
  import ShapeGrid from './canvas/ShapeGrid.svelte';
  import StylePanel from './canvas/StylePanel.svelte';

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

  interface Point {
    x: number;
    y: number;
  }

  /** Open panels that stay open while several values are tried. */
  const LASTING_PANELS = new Set(['border', 'color', 'presets', 'size', 'text']);

  let layer: HTMLDivElement | undefined = $state();
  let toolbar: HTMLDivElement | undefined = $state();
  let panel: HTMLDivElement | undefined = $state();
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
  let panelAt = $state.raw({ height: 9999, left: 0, top: 0 });
  /** The other toolbars on the canvas, which sit on top of this layer. */
  let chrome = $state.raw<Rect[]>([]);
  /** The grips that bend the selected line; the toolbar must leave them reachable. */
  let bends = $state.raw<Rect[]>([]);
  /** A new connection being drawn from the selected element. */
  let link = $state.raw<{ from: Point; over: Rect | null; to: Point } | null>(null);
  /** The drawing currently on screen, with the model of the code it was drawn from. */
  let bound = $state.raw<{ parsed: unknown; source: string; svg: SVGSVGElement } | null>(null);

  let pending:
    | {
        /** Where the new element was dropped, in window coordinates. */
        at?: Point;
        deadline: number;
        editText: boolean;
        from?: SVGSVGElement;
        target: ElementRef;
      }
    | undefined;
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
  /** Ids of the selected nodes, when there are several. */
  const group = $derived(
    model.selected.length > 1 && model.selection.every((item) => item.kind === 'node')
      ? model.nodeIds
      : []
  );
  const groupDescription = $derived(
    group.length > 1 && adapter?.describeMany && bound
      ? adapter.describeMany(group, bound.parsed)
      : null
  );
  const description = $derived(
    groupDescription ??
      (selection && adapter && bound ? adapter.describe(selection, bound.parsed, part) : null)
  );
  const connectAction = $derived(description?.actions.find((action) => action.connect));
  const openAction = $derived(description?.actions.find((action) => action.id === openMenu));
  /** A menu of drawings is shown as tiles, any other as a list. */
  const drawings = $derived(openAction?.menu?.some((option) => option.drawing) ?? false);
  const isEmpty = $derived(
    paletteItems.length > 0 && bound !== null && !bound.svg.querySelector('[data-ve-kind]')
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

  // The pills above the canvas and node dragging use what the adapter can do.
  $effect(() => {
    const control = bound ? adapter?.direction?.(bound.parsed) : undefined;
    const next =
      control && !locked
        ? { set: (value: FlowDirection) => void run(control.op(value)), value: control.value }
        : null;
    untrack(() => {
      model.direction = next;
    });
  });
  $effect(() => {
    model.regroup = adapter?.dropInGroup && !locked ? regroup : undefined;
    return () => {
      model.regroup = undefined;
    };
  });

  // ---------------------------------------------------------------------------
  // Geometry
  // ---------------------------------------------------------------------------

  const elementsOf = (target: ElementRef): Element[] =>
    bound ? taggedElements(bound.svg, target) : [];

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

  const overlaps = (a: Rect, b: Rect, gap = 4): boolean =>
    a.left < b.left + b.width + gap &&
    b.left < a.left + a.width + gap &&
    a.top < b.top + b.height + gap &&
    b.top < a.top + a.height + gap;

  const unionRect = (rects: Rect[]): Rect | undefined => {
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

  const groupRect = (): Rect | undefined =>
    unionRect(
      model.graph.nodes
        .filter((node) => group.includes(node.id))
        .map((node) => relativeRect(node.elements[0]))
    );

  /** Bring an element created by an edit into view when it landed outside the visible area. */
  const reveal = (target: ElementRef): void => {
    const rect = rectOf(target);
    const element = primaryElement(target);
    const viewport = model.camera.viewport();
    if (!rect || !layer || !viewport || !(element instanceof SVGGraphicsElement)) return;
    if (
      !chrome.some((other) => overlaps(rect, other)) &&
      rect.left >= 16 &&
      rect.top >= 16 &&
      rect.left + rect.width <= layer.clientWidth - 16 &&
      rect.top + rect.height <= layer.clientHeight - 56
    )
      return;
    const bounds = elementBounds(element, viewport);
    model.camera.glideTo(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  };

  // Parts of a bigger element (a column, a class member) hang the toolbar on
  // their container, so it does not cover the neighbouring rows.
  const toolbarStyle = $derived.by(() => {
    const around = anchorBox ?? box;
    if (!around) return '';
    const width = Math.min(toolbarWidth, layerSize.width - 16);
    const left = Math.max(
      8,
      Math.min(around.left + around.width / 2 - width / 2, layerSize.width - width - 8)
    );
    const free = ([x, y]: number[]): boolean =>
      x >= 8 &&
      x + width <= layerSize.width - 8 &&
      y >= 8 &&
      y + 44 <= layerSize.height - 8 &&
      ![...chrome, ...bends].some((other) =>
        overlaps({ height: 44, left: x, top: y, width }, other)
      );
    const above = around.top - 60;
    const below = around.top + around.height + 44;
    const highest = Math.max(
      8,
      ...chrome.filter((r) => r.top < 80).map((r) => r.top + r.height + 8)
    );
    const middle = around.top + around.height / 2 - 22;
    const [x, y] = [
      [left, above],
      [left, below],
      // Next to a line that runs up and down, where its grips are above and below.
      ...(bends.length
        ? [
            [around.left + around.width + 24, middle],
            [around.left - width - 24, middle]
          ]
        : []),
      [left, highest]
    ].find((candidate) => free(candidate)) ?? [
      left,
      Math.max(8, Math.min(above, layerSize.height - 52))
    ];
    return `left:${x}px;top:${y}px;max-width:${layerSize.width - 16}px`;
  });

  /** The open panel hangs below its button, or above it when there is more room. */
  const placePanel = (): void => {
    if (!layer || !toolbar || !panel || !openMenu) return;
    const button = toolbar.querySelector(`[data-action="${openMenu}"]`);
    if (!button) return;
    const at = relativeRect(button);
    const bar = relativeRect(toolbar);
    const { clientHeight, offsetHeight, offsetWidth: width, scrollHeight } = panel;
    const height = scrollHeight + offsetHeight - clientHeight;
    const below = bar.top + bar.height + 6;
    const spaceBelow = layer.clientHeight - below - 8;
    const spaceAbove = bar.top - 14;
    // The toolbar stays in sight: a panel that fits on neither side scrolls on the larger one.
    const under = height <= spaceBelow || (height > spaceAbove && spaceBelow >= spaceAbove);
    const shown = Math.min(height, under ? spaceBelow : spaceAbove);
    const top = under ? below : bar.top - shown - 6;
    const left = Math.max(
      8,
      Math.min(at.left + at.width / 2 - width / 2, layer.clientWidth - width - 8)
    );
    if (
      Math.abs(left - panelAt.left) > 0.5 ||
      Math.abs(top - panelAt.top) > 0.5 ||
      Math.abs(shown - panelAt.height) > 0.5
    )
      panelAt = { height: shown, left, top };
  };

  const inputStyle = $derived.by(() => {
    if (!editing) return '';
    const { rect } = editing;
    const width = Math.max(140, Math.min(rect.width + 24, 360));
    return `left:${rect.left + rect.width / 2 - width / 2}px;top:${rect.top + rect.height / 2 - 15}px;width:${width}px`;
  });

  /** Puts a new element where it was dropped instead of where the layout put it. */
  const placeAt = (target: ElementRef, at: Point): void => {
    const element = elementsOf(target)
      .map((found) => found.closest<SVGGElement>('[data-visual-node]'))
      .find(Boolean);
    const key = element?.dataset.visualNode;
    const viewport = model.camera.viewport();
    const view = model.camera.snapshot()?.bounds;
    const frameRect = model.svg?.getBoundingClientRect();
    if (!element || !key || !viewport || !view || !frameRect || !model.svg) return;
    // The camera has just been set and reaches the drawing one frame later, so its own
    // numbers are used instead of the matrix of the drawing.
    const point = {
      x: view.x + ((at.x - frameRect.left) / frameRect.width) * view.width,
      y: view.y + ((at.y - frameRect.top) / frameRect.height) * view.height
    };
    const bounds = elementBounds(element, viewport);
    const offset = model.layout.offsets[key] ?? { x: 0, y: 0 };
    const layout: VisualLayout = {
      ...model.layout,
      mode: 'manual',
      offsets: {
        ...model.layout.offsets,
        [key]: {
          x: offset.x + point.x - bounds.x - bounds.width / 2,
          y: offset.y + point.y - bounds.y - bounds.height / 2
        }
      }
    };
    applyVisualLayout(model.svg, layout);
    model.settle(layout);
  };

  const frame = (): void => {
    if (!layer) return;
    if (layer.clientWidth !== layerSize.width || layer.clientHeight !== layerSize.height)
      layerSize = { height: layer.clientHeight, width: layer.clientWidth };
    if (pending) {
      const { at, editText, from, target } = pending;
      if (
        bound &&
        bound.svg !== from &&
        adapter?.describe(target, bound.parsed, null) &&
        primaryElement(target)
      ) {
        pending = undefined;
        if (at) placeAt(target, at);
        select(target);
        // Keep the canvas tools (fit, related, properties) on the same element.
        model.select([...canvasIdsOf(target)][0]);
        if (!at) revealIn = 3;
        if (editText) void tick().then(() => startEdit());
      } else if (Date.now() > pending.deadline) pending = undefined;
    }

    if (!selection && !groupDescription) return;
    const next = selection ? rectOf(selection) : groupRect();
    if (!next) {
      if (box) box = null;
      return;
    }
    const bars = [
      ...(layer.parentElement?.querySelectorAll<HTMLElement>('[data-canvas-chrome]') ?? [])
    ]
      .map(relativeRect)
      .filter((rect) => rect.width > 0 && rect.height > 0);
    if (bars.length !== chrome.length || bars.some((rect, index) => !sameRect(rect, chrome[index])))
      chrome = bars;
    const grips = [...(model.svg?.querySelectorAll('[data-edge-bend]') ?? [])].map((grip) =>
      relativeRect(grip)
    );
    if (grips.length !== bends.length || grips.some((rect, i) => !sameRect(rect, bends[i])))
      bends = grips;
    if (selection && revealIn > 0 && --revealIn === 0) reveal(selection);
    if (selection && editing) {
      // Follow the text being edited: the diagram may still be settling (re-layout, pan/zoom).
      const element = partElement(selection, editing.part) ?? captionOf(selection);
      const rect = element ? relativeRect(element) : next;
      if (!sameRect(editing.rect, rect)) editing.rect = rect;
    }
    if (!sameRect(box, next)) box = next;
    const line =
      Boolean(selection) &&
      /^(path|line)$/.test(primaryElement(selection as ElementRef)?.localName ?? '');
    if (outlined === line) outlined = !line;
    const anchor = description?.anchor ? (rectOf(description.anchor) ?? null) : null;
    if (!sameRect(anchorBox, anchor)) anchorBox = anchor;
    if (toolbar && Math.abs(toolbar.scrollWidth + 2 - toolbarWidth) > 1)
      toolbarWidth = toolbar.scrollWidth + 2;
    placePanel();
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
    if (event.shiftKey) {
      // The canvas model has just added or removed a node; one selection at a time is shown.
      select();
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
    if (!target) {
      addAt(event);
      return;
    }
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
      if (openMenu) openMenu = null;
      else if (connecting) connecting = null;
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
        void run(remove.op, { removes: true });
      }
    } else if (event.key === 'Enter' && description.text && !target?.closest('button, a')) {
      event.preventDefault();
      startEdit();
    } else if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      const id = { KeyD: 'duplicate', KeyG: 'group' }[event.code];
      const action = id && description.actions.find((candidate) => candidate.id === id);
      if (!action || !action.op) return;
      event.preventDefault();
      void run(action.op);
    }
  };

  /** Double-clicking empty canvas adds the most common element there. */
  const addAt = (event: MouseEvent): void => {
    if (!isVisualLayoutSupported(model.type)) return;
    for (const { op, picker } of paletteItems) {
      const first = picker?.kind === 'shapes' ? picker.op('rect') : op;
      if (!first) continue;
      event.preventDefault();
      void run(first, { at: { x: event.clientX, y: event.clientY } });
      return;
    }
  };

  // ---------------------------------------------------------------------------
  // Operations
  // ---------------------------------------------------------------------------

  const painted = (): Promise<void> =>
    new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        resolve();
      };
      // Frames stop in a tab that is not visible.
      const timer = setTimeout(done, 60);
      requestAnimationFrame(() => setTimeout(done, 0));
    });

  /** Takes what is being deleted off the canvas at once, ahead of the new drawing. */
  const hideSelected = (): (() => void) => {
    const nodes = model.selection.filter((item) => item.kind === 'node');
    const elements = new Set<Element>([
      ...(selection ? elementsOf(selection) : []),
      ...nodes.flatMap((node) => node.elements),
      ...model.graph.edges
        .filter((edge) => edge.nodeIds.some((id) => nodes.some((node) => node.id === id)))
        .flatMap((edge) => edge.elements)
    ]);
    for (const element of elements) element.classList.add('canvas-leaving');
    return () => {
      for (const element of elements) element.classList.remove('canvas-leaving');
    };
  };

  /** Adds something once the previous change is drawn, so that quick presses all count. */
  const add = async (op: EditOp, at?: Point): Promise<void> => {
    const deadline = Date.now() + 4000;
    while ((busy || (bound && bound.source !== model.code)) && Date.now() < deadline)
      await painted();
    await run(op, { at });
  };

  const run = async (
    op: EditOp | undefined,
    options: { at?: Point; keepPanel?: boolean; layout?: VisualLayout; removes?: boolean } = {}
  ): Promise<boolean> => {
    if (!op || !adapter || !bound || busy) return false;
    if (!options.keepPanel) openMenu = null;
    if (locked) {
      model.message = previewUpdates.pending
        ? 'Update the drawing to keep editing on it.'
        : 'Fix the syntax error in the code to keep editing on the diagram.';
      return false;
    }
    // The drawing is about to be replaced; its elements no longer match the code.
    if (bound.source !== model.code) return false;

    const { at } = options;
    const over = at && adapter.insideGroup ? groupAt(at) : undefined;
    let result: EditResult;
    try {
      result = adapter.apply(
        bound.source,
        bound.parsed,
        over && adapter.insideGroup ? adapter.insideGroup(op, over) : op
      );
    } catch (error) {
      if (!(error instanceof EditError)) console.error('Visual edit failed', error);
      model.message =
        error instanceof EditError
          ? error.message
          : 'Could not apply this change. Edit the code instead.';
      return false;
    }

    const { source, svg: from } = bound;
    if (result.edits.length) {
      const visualLayout = result.resetLayout
        ? emptyVisualLayout(model.layout.engine)
        : result.rename
          ? renameLayoutNode(model.layout, result.rename.from, result.rename.to)
          : at && isVisualLayoutSupported(model.type)
            ? // Placing something by hand means the rest should not be rearranged around it.
              { ...model.layout, mode: 'manual' as const }
            : options.layout;
      busy = true;
      const restore = options.removes ? hideSelected() : undefined;
      // Let the press be seen before the drawing takes over the page.
      await painted();
      // Someone else may have changed the code in the meantime.
      const current = model.code === source;
      if (!current) model.message = 'The code has just changed. Try again.';
      let applied = false;
      try {
        applied =
          current &&
          (await model.editDocument(
            {
              code: applyEdits(source, result.edits),
              config: model.config,
              ...(result.resetLayout ? { resetView: true } : {}),
              ...(visualLayout ? { visualLayout } : {})
            },
            result.rename
          ));
      } finally {
        busy = false;
        if (!applied) restore?.();
      }
      if (!applied) return false;
      model.message = '';
    }

    if (result.select === null) clearSelection();
    else if (result.select) {
      const { select: target } = result;
      const same = selection?.id === target.id && selection.kind === target.kind;
      // The same element stays selected while it is redrawn, so its toolbar does not flicker.
      if (same && !result.editText) return true;
      select();
      pending = {
        at,
        deadline: Date.now() + 4000,
        editText: Boolean(result.editText),
        from: result.edits.length ? from : undefined,
        target
      };
    }
    return true;
  };

  const groupAt = (at: Point): string | undefined =>
    document
      .elementsFromPoint(at.x, at.y)
      .map((element) => element.closest<SVGElement>('[data-ve-kind="group"]')?.dataset.veId)
      .find(Boolean);

  /** Nodes were dragged into another group (or out of one): move them there in the code. */
  const regroup = (keys: string[], target: string | null): boolean => {
    if (!adapter?.dropInGroup || !bound || busy || bound.source !== model.code) return false;
    const op = adapter.dropInGroup(keys, target, bound.parsed);
    if (!op) return false;
    const { svg } = bound;
    const { layout } = model;
    const offsets = Object.fromEntries(
      Object.entries(layout.offsets).filter(([key]) => !keys.includes(key))
    );
    void run(op, { layout: { ...layout, offsets } }).then((moved) => {
      if (!moved) applyVisualLayout(svg, layout);
    });
    return true;
  };

  // ---------------------------------------------------------------------------
  // Drawing a connection
  // ---------------------------------------------------------------------------

  let linkDragged = false;

  const startLink = (event: PointerEvent): void => {
    const connect = connectAction?.connect;
    const source = selection;
    if (!connect || !source || !layer || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const connectNew = description?.connectNew;
    const origin = layer.getBoundingClientRect();
    const button = relativeRect(event.currentTarget as Element);
    const from = { x: button.left + button.width / 2, y: button.top + button.height / 2 };
    const start = { x: event.clientX, y: event.clientY };
    linkDragged = false;
    const targetAt = (at: PointerEvent): ElementRef | 'self' | undefined => {
      for (const element of document.elementsFromPoint(at.clientX, at.clientY)) {
        const tagged = element.closest<SVGElement>('[data-ve-kind]');
        const { veId: id, veKind: kind } = tagged?.dataset ?? {};
        if (id === undefined || !kind || !connect.kinds.includes(kind)) continue;
        return id === source.id && kind === source.kind ? 'self' : { id, kind };
      }
      return undefined;
    };
    const move = (next: PointerEvent): void => {
      if (!linkDragged && Math.hypot(next.clientX - start.x, next.clientY - start.y) < 6) return;
      linkDragged = true;
      const target = targetAt(next);
      link = {
        from,
        over: target && target !== 'self' ? (rectOf(target) ?? null) : null,
        to: { x: next.clientX - origin.left, y: next.clientY - origin.top }
      };
    };
    const stop = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', key, true);
      link = null;
    };
    const up = (next: PointerEvent): void => {
      stop();
      if (!linkDragged) return;
      const target = targetAt(next);
      if (target === 'self') return;
      const under = document.elementFromPoint(next.clientX, next.clientY);
      if (target) void run(connect.op(target));
      else if (connectNew && under && root?.contains(under))
        void run(connectNew, { at: { x: next.clientX, y: next.clientY } });
    };
    const key = (next: KeyboardEvent): void => {
      if (next.key !== 'Escape') return;
      next.stopPropagation();
      stop();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', key, true);
  };

  /** Pressing a side handle without dragging lets the other end be picked with a click. */
  const pickTarget = (): void => {
    if (!linkDragged && connectAction) onAction(connectAction);
    linkDragged = false;
  };

  const onAction = (action: EditAction): void => {
    if (action.menu || action.panel) {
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
    void run(action.op, { removes: action.id === 'delete' });
  };

  const isStyling = (action: EditAction | undefined): boolean =>
    /^(fill|border|text-color|presets)$/.test(action?.id ?? '');

  /** The colors the selected element is drawn with, for the buttons that change them. */
  const drawn = $derived.by(() => {
    const element = selection && bound ? primaryElement(selection) : undefined;
    const shape = element?.querySelector('rect, polygon, circle, ellipse, path');
    const text = element?.querySelector('.nodeLabel, .cluster-label, text, .label');
    return {
      fill: shape ? getComputedStyle(shape).fill : undefined,
      text: text ? getComputedStyle(text).color : undefined
    };
  });

  const showInCode = (): void => {
    if (description?.range && bound)
      onSourceSelect?.({ ...description.range, sourceCode: bound.source });
  };

  // ---------------------------------------------------------------------------
  // Inline text editing
  // ---------------------------------------------------------------------------

  /** The text below a picture, so that the field does not cover the picture itself. */
  const captionOf = (target: ElementRef): Element | undefined => {
    const element = primaryElement(target);
    const caption = element?.querySelector('image') && element.querySelector('.label');
    return caption && caption.getBoundingClientRect().width > 0 ? caption : undefined;
  };

  const startEdit = (): void => {
    const text = description?.text;
    if (!text || !selection || locked) return;
    const rect = partElement(selection, text.part) ?? captionOf(selection);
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

  $effect(() => {
    if (group.length > 1)
      untrack(() => {
        if (selection) select();
      });
    else if (!selection)
      untrack(() => {
        box = null;
        openMenu = null;
      });
  });

  const canvasIdsOf = (target: ElementRef): Set<string | undefined> =>
    new Set(
      elementsOf(target)
        .map((element) => element.closest<SVGElement>('[data-canvas-id]')?.dataset.canvasId)
        .filter(Boolean)
    );

  // Dragging, searching and keyboard navigation change the selection of the canvas; the tools
  // follow it. Elements the canvas does not know, such as groups, keep their own selection.
  $effect(() => {
    const [id, ...others] = model.selected;
    const current = bound;
    untrack(() => {
      if (pending || editing || others.length || !current || current.svg !== model.svg) return;
      const known = selection ? canvasIdsOf(selection) : new Set<string>();
      if (!id) {
        if (known.size) clearSelection();
        return;
      }
      if (known.has(id)) return;
      const drawn = model.selection[0]?.elements[0];
      const tagged =
        drawn?.closest<SVGElement>('[data-ve-kind]') ??
        drawn?.querySelector<SVGElement>('[data-ve-kind]');
      const { veId, veKind } = tagged?.dataset ?? {};
      if (tagged && veKind && veId !== undefined) select({ id: veId, kind: veKind }, null, tagged);
    });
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

{#snippet actionButton(action: EditAction)}
  <button
    class="canvas-button"
    title={action.label}
    aria-label={action.label}
    data-action={action.id}
    aria-pressed={action.active || connecting?.id === action.id ? true : undefined}
    aria-haspopup={action.menu ? 'menu' : action.panel ? 'dialog' : undefined}
    aria-expanded={action.menu || action.panel ? openMenu === action.id : undefined}
    disabled={locked || action.disabled}
    onclick={() => onAction(action)}>
    {#if action.text}
      <span class="px-0.5 text-[11px] font-bold">{action.text}</span>
    {:else if action.panel?.kind === 'color'}
      {@const { property = 'fill', style } = action.panel}
      <span
        class="size-[22px] rounded-full border border-[color-mix(in_srgb,currentColor_18%,transparent)]"
        style:background-color={style[property] ??
          (property === 'fill' ? drawn.fill : 'currentColor')}></span>
    {:else if action.panel?.kind === 'border'}
      <span
        class="size-[22px] rounded-full border-[2.5px]"
        style:border-color={action.panel.style.stroke ?? 'currentColor'}></span>
    {:else if action.panel?.kind === 'text'}
      <span class="grid justify-items-center gap-0.5 text-lg leading-[18px] font-semibold"
        >A<span
          class="h-[3px] w-5 rounded-full"
          style:background-color={action.panel.style.color ?? drawn.text ?? 'currentColor'}></span
        ></span>
    {:else if action.icon}
      <EditGlyph icon={action.icon} class="size-[21px]" />
    {/if}
  </button>
{/snippet}

{#snippet divider()}
  <span class="mx-1 h-6 w-0.5 shrink-0 rounded-full bg-[var(--canvas-pill-hover)]"></span>
{/snippet}

{#if adapter && bound}
  <div
    bind:this={layer}
    data-visual-edit
    class={[
      'pointer-events-none absolute inset-0 overflow-hidden text-sm',
      openMenu ? 'z-40' : 'z-20'
    ]}>
    {#if paletteItems.length && !model.presenting}
      <InsertToolbar items={paletteItems} {layer} disabled={locked} onadd={add} />
    {/if}

    {#if isEmpty && !model.presenting}
      <div class="absolute inset-0 grid place-items-center">
        <div class="max-w-72 text-center">
          <p class="font-medium">This diagram is empty</p>
          <p class="mt-1 text-xs text-muted-foreground">
            Pick something from the toolbar on the left, or double-click the canvas.
          </p>
        </div>
      </div>
    {/if}

    {#if connecting}
      <div
        class="absolute top-16 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-[var(--canvas-select)] px-3 py-1.5 text-xs whitespace-nowrap text-white shadow"
        role="status">
        <ConnectIcon class="size-4" />{connecting.hint} · Esc to cancel
      </div>
    {/if}

    {#if link}
      <svg class="absolute inset-0 size-full" aria-hidden="true">
        {#if link.over}
          <rect
            x={link.over.left - 4}
            y={link.over.top - 4}
            width={link.over.width + 8}
            height={link.over.height + 8}
            rx="8"
            fill="none"
            stroke="var(--canvas-select)"
            stroke-width="2" />
        {/if}
        <line
          x1={link.from.x}
          y1={link.from.y}
          x2={link.to.x}
          y2={link.to.y}
          stroke="var(--canvas-select)"
          stroke-width="2"
          stroke-dasharray="6 4" />
        <circle cx={link.to.x} cy={link.to.y} r="4" fill="var(--canvas-select)" />
      </svg>
    {/if}

    {#if description && box && !model.presenting}
      <div
        class={[
          'absolute border-2 border-[var(--canvas-select)]',
          groupDescription ? 'border-dashed' : outlined && 'element-frame',
          !outlined && 'hidden'
        ]}
        style:left={`${box.left - 5}px`}
        style:top={`${box.top - 5}px`}
        style:width={`${box.width + 10}px`}
        style:height={`${box.height + 10}px`}>
      </div>

      {#if !editing}
        {#if !link}
          <div
            bind:this={toolbar}
            class="canvas-float pointer-events-auto absolute z-10 flex items-center gap-1 overflow-x-auto px-2 py-[5px] whitespace-nowrap"
            style={toolbarStyle}
            role="toolbar"
            aria-label={`${description.title} tools`}>
            {#each description.actions as action, index (action.id)}
              {@const previous = description.actions[index - 1]}
              {#if action.id === 'delete' && description.range && onSourceSelect}
                {@render divider()}
                <button
                  class="canvas-button"
                  title="Show in code"
                  aria-label="Show in code"
                  onclick={showInCode}><CodeIcon class="size-[21px]" /></button>
              {/if}
              {#if index > 0 && (isStyling(action) !== isStyling(previous) || action.id === 'delete')}
                {@render divider()}
              {/if}
              {@render actionButton(action)}
            {/each}
          </div>

          {#if openAction && (openAction.menu || openAction.panel)}
            <div
              bind:this={panel}
              class={[
                'canvas-panel thin-scroll pointer-events-auto absolute z-20 overflow-y-auto',
                drawings && 'w-[17rem] p-4',
                openAction.menu && !drawings && 'min-w-52 space-y-1 p-2',
                openAction.panel &&
                  {
                    image: 'w-80 p-4',
                    presets: 'w-[19.5rem] p-5',
                    shapes: 'w-[16.75rem] px-3 py-4'
                  }[openAction.panel.kind as string],
                openAction.panel &&
                  !['image', 'presets', 'shapes'].includes(openAction.panel.kind) &&
                  'w-[16.75rem] px-3 py-4'
              ]}
              style:left={`${panelAt.left}px`}
              style:max-height={`${panelAt.height}px`}
              style:top={`${panelAt.top}px`}
              role={openAction.menu ? 'menu' : 'dialog'}
              aria-label={openAction.label}>
              {#if openAction.menu && drawings}
                <h2 class="mb-3 text-center text-[17px] font-semibold">{openAction.label}</h2>
                <div
                  class={[
                    'grid gap-1',
                    openAction.menu.length > 3 ? 'grid-cols-4' : 'grid-cols-3'
                  ]}>
                  {#each openAction.menu as option (option.label)}
                    <button
                      class="canvas-tile h-12"
                      role="menuitemradio"
                      title={option.label}
                      aria-label={option.label}
                      aria-checked={Boolean(option.active)}
                      onclick={() => run(option.op)}
                      >{#if option.drawing}<LinkGlyph drawing={option.drawing} />{/if}</button>
                  {/each}
                </div>
              {:else if openAction.menu}
                {#each openAction.menu as option (option.label)}
                  <button
                    class="canvas-option !py-2 !text-sm"
                    role="menuitemradio"
                    aria-checked={Boolean(option.active)}
                    onclick={() => run(option.op)}
                    >{option.label}{#if option.active}<CheckIcon class="size-4" />{/if}</button>
                {/each}
              {:else if openAction.panel?.kind === 'shapes'}
                {@const { op, value } = openAction.panel}
                <ShapeGrid {value} onpick={(shape) => run(op(shape))} />
              {:else if openAction.panel?.kind === 'image'}
                {@const { op, value } = openAction.panel}
                <ImagePicker {value} submitLabel="Change picture" onpick={(url) => run(op(url))} />
              {:else if openAction.panel?.kind === 'size'}
                {@const { op, value } = openAction.panel}
                <PictureSize {value} onpick={(height) => run(op(height), { keepPanel: true })} />
              {:else if openAction.panel}
                <StylePanel
                  panel={openAction.panel}
                  onop={(op) =>
                    run(op, { keepPanel: LASTING_PANELS.has(openAction.panel?.kind ?? '') })} />
              {/if}
            </div>
          {/if}
        {/if}

        {#if selection && !connecting && !locked && !openMenu}
          {#if connectAction && outlined}
            {#each ['left', 'right'] as side (side)}
              <button
                class="handle"
                style:left={`${side === 'left' ? box.left - 14 : box.left + box.width + 14}px`}
                style:top={`${box.top + box.height / 2}px`}
                tabindex="-1"
                title="Drag to another node to connect"
                aria-label={`Connect from the ${side} side`}
                onpointerdown={startLink}
                onclick={pickTarget}></button>
            {/each}
          {/if}
          {#if description.quickAdd}
            <button
              class="add"
              style:left={`${box.left + box.width / 2}px`}
              style:top={`${box.top + box.height + 22}px`}
              title={connectAction
                ? `${description.quickAdd.label} · drag to connect`
                : description.quickAdd.label}
              aria-label={description.quickAdd.label}
              onpointerdown={startLink}
              onclick={() => {
                if (!linkDragged) void run(description.quickAdd?.op);
                linkDragged = false;
              }}><AddIcon /></button>
          {/if}
        {/if}
      {/if}
    {/if}

    {#if editing}
      <input
        bind:this={input}
        bind:value={editing.value}
        class="pointer-events-auto absolute h-[30px] rounded border-2 border-[var(--canvas-select)] bg-background px-2 text-center text-sm text-foreground shadow-md outline-none"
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
  .handle {
    pointer-events: auto;
    position: absolute;
    width: 0.625rem;
    height: 0.625rem;
    transform: translate(-50%, -50%);
    touch-action: none;
    cursor: crosshair;
    border-radius: 9999px;
    background: var(--canvas-select);
    transition:
      width 0.1s,
      height 0.1s;
  }
  .handle::after {
    position: absolute;
    inset: -0.5rem;
    content: '';
  }
  .handle:hover {
    width: 0.875rem;
    height: 0.875rem;
  }
  /* A dot that opens up into a button, which it always is without a mouse to point with. */
  .add {
    pointer-events: auto;
    position: absolute;
    display: grid;
    width: 0.75rem;
    height: 0.75rem;
    transform: translate(-50%, -50%);
    touch-action: none;
    place-items: center;
    border-radius: 9999px;
    background: var(--canvas-select);
    color: white;
    transition:
      width 0.1s,
      height 0.1s;
  }
  .add::after {
    position: absolute;
    inset: -0.625rem;
    content: '';
  }
  .add :global(svg) {
    width: 100%;
    height: 100%;
    opacity: 0;
  }
  .add:hover,
  .add:focus-visible {
    width: 1.75rem;
    height: 1.75rem;
  }
  .add:hover :global(svg),
  .add:focus-visible :global(svg) {
    opacity: 1;
  }
  @media (hover: none) {
    .add {
      width: 1.75rem;
      height: 1.75rem;
    }
    .add :global(svg) {
      opacity: 1;
    }
  }
</style>
