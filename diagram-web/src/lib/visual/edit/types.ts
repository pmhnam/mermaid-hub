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

export interface EditOp {
  type: string;
}

export interface EditResult {
  edits: TextEdit[];
  /** Start editing the text of `select` as soon as it is drawn. */
  editText?: boolean;
  /** A node key changed: saved positions of `from` must follow to `to`. */
  rename?: { from: string; to: string };
  /** Element to select once the diagram is redrawn; `null` clears the selection. */
  select?: ElementRef | null;
}

/** Names the layer maps to icon components; adapters stay free of UI imports. */
export type EditIcon =
  | 'add'
  | 'circle'
  | 'connect'
  | 'copy'
  | 'delete'
  | 'diamond'
  | 'function'
  | 'key'
  | 'line'
  | 'note'
  | 'person'
  | 'play'
  | 'rectangle'
  | 'replay'
  | 'shape'
  | 'stop'
  | 'swap'
  | 'table'
  | 'text';

export interface MenuOption<O extends EditOp = EditOp> {
  active?: boolean;
  label: string;
  op: O;
}

export interface ConnectMode<O extends EditOp = EditOp> {
  hint: string;
  /** Element kinds that can be picked as the other end. */
  kinds: string[];
  op(target: ElementRef): O;
}

/**
 * A button of the floating toolbar. Exactly one of op / menu / connect / editText /
 * editPart is set.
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
  quickAdd?: { label: string; op: O };
  /** Where the element lives in the code ("Show in code"). */
  range?: { end: number; start: number };
  text?: EditableText<O>;
  title: string;
}

export interface PaletteItem<O extends EditOp = EditOp> {
  icon: EditIcon;
  id: string;
  label: string;
  op: O;
}

export interface DiagramAdapter<M = unknown, O extends EditOp = EditOp> {
  /** Text edits for one operation. Throws `EditError` with a user-facing message. */
  apply(source: string, model: M, op: O): EditResult;
  /** Tags the rendered SVG so clicks can be traced back to model elements. */
  bind(svg: SVGSVGElement, model: M): void;
  describe(ref: ElementRef, model: M, part?: string | null): ElementDescription<O> | null;
  kind: string;
  palette(model: M): PaletteItem<O>[];
  parse(source: string): M;
}
