/**
 * Contract between the on-canvas editing layer (`VisualEditLayer.svelte`) and the
 * per-diagram adapters in this folder.
 *
 * The code stays the single source of truth: an adapter turns one UI operation into
 * a few small text edits, and the caller pushes the edited code through the normal
 * document pipeline (validation, undo history, collaboration).
 */

/** Replace `source.slice(start, end)` with `text`. Offsets refer to the original source. */
export interface TextEdit {
  end: number;
  start: number;
  text: string;
}

/** An element of the diagram, as tagged on the SVG with `data-ve-kind` / `data-ve-id`. */
export interface ElementRef {
  id: string;
  kind: string;
}

/** `null` removes the property. */
export type StylePatch = Record<string, string | null>;

export interface EditOp {
  type: string;
}

export interface EditResult {
  edits: TextEdit[];
  /** Start editing the text of `select` as soon as it is drawn. */
  editText?: boolean;
  /** A node key changed: saved positions of `from` must follow to `to`. */
  rename?: { from: string; to: string };
  /** The arrangement changed as a whole, so positions set by hand no longer apply. */
  resetLayout?: boolean;
  /** Element to select once the diagram is redrawn; `null` clears the selection. */
  select?: ElementRef | null;
}

/** Names the layer maps to icon components; adapters stay free of UI imports. */
export type EditIcon =
  | 'add'
  | 'arrow'
  | 'border'
  | 'brush'
  | 'circle'
  | 'cloud'
  | 'connect'
  | 'copy'
  | 'delete'
  | 'diamond'
  | 'emoji'
  | 'fill'
  | 'function'
  | 'group'
  | 'image'
  | 'key'
  | 'line'
  | 'note'
  | 'person'
  | 'play'
  | 'rectangle'
  | 'replay'
  | 'shape'
  | 'shapes'
  | 'size'
  | 'stop'
  | 'subgraph'
  | 'swap'
  | 'table'
  | 'text'
  | 'textBox'
  | 'textColor'
  | 'ungroup';

/** Drawings of a line, for menus where a picture says more than its name. */
export type LinkDrawing =
  | 'arrow'
  | 'arrow-both'
  | 'circle'
  | 'circle-both'
  | 'cross'
  | 'cross-both'
  | 'dotted'
  | 'none'
  | 'solid'
  | 'thick';

export interface MenuOption<O extends EditOp = EditOp> {
  active?: boolean;
  drawing?: LinkDrawing;
  label: string;
  op: O;
}

export interface ConnectMode<O extends EditOp = EditOp> {
  hint: string;
  /** Element kinds that can be picked as the other end. */
  kinds: string[];
  op(target: ElementRef): O;
}

/** A popover of the floating toolbar that is richer than a list of options. */
export type EditPanel<O extends EditOp = EditOp> =
  | {
      kind: 'border' | 'color' | 'presets' | 'text';
      /** Only colors can be set: the syntax of class diagrams takes no property with a hyphen. */
      onlyColors?: boolean;
      op(patch: StylePatch): O;
      /** Property a colour panel changes. */
      property?: 'fill' | 'stroke';
      /** Style in effect, used to mark the current choice. */
      style: Record<string, string>;
      title: string;
    }
  | { kind: 'image'; op(url: string): O; title: string; value: string }
  | { kind: 'shapes'; op(shape: string): O; title: string; value: string }
  /** Height of a picture; its width follows. */
  | { kind: 'size'; op(height: number): O; title: string; value?: number };

/**
 * A button of the floating toolbar. Exactly one of op / menu / panel / connect /
 * editText / editPart is set.
 */
export interface EditAction<O extends EditOp = EditOp> {
  active?: boolean;
  connect?: ConnectMode<O>;
  disabled?: boolean;
  /** Starts inline editing of this part of the element (see `describe`'s `part`). */
  editPart?: string;
  /** Starts inline editing of the element's text. */
  editText?: boolean;
  icon?: EditIcon;
  id: string;
  label: string;
  menu?: MenuOption<O>[];
  op?: O;
  panel?: EditPanel<O>;
  /** Short caption shown instead of an icon (for example `PK`). */
  text?: string;
}

export interface EditableText<O extends EditOp = EditOp> {
  allowEmpty?: boolean;
  op(value: string): O;
  /** `data-ve-part` of the piece of the element the inline input is placed over. */
  part?: string;
  placeholder?: string;
  value: string;
}

export interface ElementDescription<O extends EditOp = EditOp> {
  actions: EditAction<O>[];
  /** Hang the toolbar on this container instead of the element itself. */
  anchor?: ElementRef;
  /** Creates an element connected to this one; used when a connection is dropped on empty canvas. */
  connectNew?: O;
  quickAdd?: { label: string; op: O };
  /** Where the element lives in the code ("Show in code"). */
  range?: { end: number; start: number };
  text?: EditableText<O>;
  title: string;
}

export interface PaletteItem<O extends EditOp = EditOp> {
  /** Short caption under the icon. */
  caption?: string;
  icon: EditIcon;
  id: string;
  label: string;
  /** Pressing the button adds this element. */
  op?: O;
  /** Opens a picker instead of adding one fixed element. */
  picker?:
    | { kind: 'icons'; op(icon: string, label: string): O }
    | { kind: 'image'; op(url: string): O }
    | { kind: 'shapes'; op(shape: string): O };
}

export interface DirectionControl<O extends EditOp = EditOp> {
  op(direction: 'BT' | 'LR' | 'RL' | 'TB'): O;
  value: 'BT' | 'LR' | 'RL' | 'TB';
}

export interface DiagramAdapter<M = unknown, O extends EditOp = EditOp> {
  /** Text edits for one operation. Throws `EditError` with a user-facing message. */
  apply(source: string, model: M, op: O): EditResult;
  /** Tags the rendered SVG so clicks can be traced back to model elements. */
  bind(svg: SVGSVGElement, model: M): void;
  describe(ref: ElementRef, model: M, part?: string | null): ElementDescription<O> | null;
  /** What can be done with several nodes at once. */
  describeMany?(ids: string[], model: M): ElementDescription<O> | null;
  /** Direction the diagram flows in, when it can be changed. */
  direction?(model: M): DirectionControl<O> | null;
  /** Nodes were dragged and released over the group `group` (`null`: over none). */
  dropInGroup?(ids: string[], group: string | null, model: M): O | null;
  /** The same insertion, but inside a group; the element was dropped on that group. */
  insideGroup?(op: O, group: string): O;
  kind: string;
  palette(model: M): PaletteItem<O>[];
  parse(source: string): M;
}
