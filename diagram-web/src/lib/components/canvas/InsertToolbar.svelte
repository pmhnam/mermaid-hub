<script lang="ts">
  /**
   * Elements that can be added to the diagram. Pressing one adds it where the automatic
   * layout puts it; dragging one onto the canvas puts it where it is dropped.
   */
  import type { EditIcon, EditOp, PaletteItem } from '$/visual/edit/types';
  import { samplePicture } from '$/visual/pictures';
  import { onDestroy } from 'svelte';
  import EditGlyph from './EditGlyph.svelte';
  import IconGrid from './IconGrid.svelte';
  import ShapeGrid from './ShapeGrid.svelte';
  import ShapeIcon from './ShapeIcon.svelte';

  type Picker = NonNullable<PaletteItem['picker']>;
  type ShapePicker = Extract<Picker, { kind: 'shapes' }>;
  type IconPicker = Extract<Picker, { kind: 'icons' }>;
  interface Preview {
    className?: string;
    icon?: EditIcon;
    shape?: string;
  }

  let {
    disabled = false,
    items,
    layer,
    onadd
  }: {
    disabled?: boolean;
    items: PaletteItem[];
    /** Element the toolbar is placed in; positions are relative to it. */
    layer?: HTMLElement;
    /** `at`: where the element was dropped, in window coordinates. */
    onadd: (op: EditOp, at?: { x: number; y: number }) => void;
  } = $props();

  let toolbar: HTMLDivElement | undefined = $state();
  let openId = $state<string | null>(null);
  let ghost = $state.raw<(Preview & { x: number; y: number }) | null>(null);
  let release: (() => void) | undefined;

  const open = $derived(items.find((item) => item.id === openId));

  /** What pressing the button adds at once; a picture starts as a sample, to be changed on the canvas. */
  const directOp = ({ op, picker }: PaletteItem): EditOp | undefined =>
    picker?.kind === 'image' ? picker.op(samplePicture()) : op;

  const add = (op: EditOp | undefined): void => {
    openId = null;
    if (op) onadd(op);
  };

  const grab = (event: PointerEvent, op: () => EditOp | undefined, preview: Preview): void => {
    if (disabled || event.button !== 0 || !event.isPrimary) return;
    release?.();
    const start = { x: event.clientX, y: event.clientY };
    let moved = false;
    const move = (next: PointerEvent): void => {
      if (!moved && Math.hypot(next.clientX - start.x, next.clientY - start.y) < 6) return;
      moved = true;
      next.preventDefault();
      const origin = layer?.getBoundingClientRect() ?? { left: 0, top: 0 };
      ghost = { ...preview, x: next.clientX - origin.left, y: next.clientY - origin.top };
    };
    const up = (next: PointerEvent): void => {
      release?.();
      if (!moved) return;
      const under = document.elementFromPoint(next.clientX, next.clientY);
      if (!under || toolbar?.contains(under) || !layer?.parentElement?.contains(under)) return;
      // Closing the panel first would take away the picker that `op` reads.
      const added = op();
      openId = null;
      if (added) onadd(added, { x: next.clientX, y: next.clientY });
    };
    const key = (next: KeyboardEvent): void => {
      if (next.key !== 'Escape') return;
      next.stopPropagation();
      release?.();
    };
    const cancel = (): void => release?.();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    release = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      release = undefined;
      ghost = null;
    };
  };
  onDestroy(() => release?.());
</script>

<svelte:window
  onpointerdown={(event) => {
    if (openId && !(event.target instanceof Node && toolbar?.contains(event.target))) openId = null;
  }}
  onkeydown={(event) => {
    if (event.key === 'Escape') openId = null;
  }} />

<div bind:this={toolbar} data-canvas-chrome class="absolute top-1/2 left-3 -translate-y-1/2">
  <div
    class="canvas-bar canvas-rail pointer-events-auto"
    role="toolbar"
    aria-orientation="vertical"
    aria-label="Add to diagram">
    {#each items as item (item.id)}
      {@const direct = directOp(item)}
      <button
        class={['canvas-button canvas-tip', direct && 'cursor-grab']}
        data-tip={item.caption ?? item.label.replace(/^Add /, '')}
        aria-label={item.label}
        aria-haspopup={direct ? undefined : 'dialog'}
        aria-expanded={direct ? undefined : openId === item.id}
        {disabled}
        onpointerdown={(event) => {
          if (direct) grab(event, () => direct, { icon: item.icon });
        }}
        onclick={() => {
          if (direct) add(direct);
          else openId = openId === item.id ? null : item.id;
        }}>
        <EditGlyph icon={item.icon} class="size-[23px]" />
      </button>
    {/each}
  </div>

  {#if open?.picker}
    <div
      class={[
        'canvas-panel pointer-events-auto absolute top-1/2 left-full ml-2 -translate-y-1/2',
        open.picker.kind === 'shapes'
          ? 'thin-scroll max-h-[calc(100cqh-8.5rem)] w-[16.75rem] overflow-y-auto px-3 py-4'
          : 'flex max-h-[min(24.5rem,calc(100cqh-8.5rem))] w-[22.75rem] max-w-[calc(100cqw-5rem)] flex-col p-4'
      ]}
      role="dialog"
      aria-label={open.label}>
      {#if open.picker.kind === 'shapes'}
        {@const picker = open.picker as ShapePicker}
        <ShapeGrid
          onpick={(shape) => add(picker.op(shape))}
          ongrab={(event, shape) => grab(event, () => picker.op(shape), { shape })} />
      {:else if open.picker.kind === 'icons'}
        {@const picker = open.picker as IconPicker}
        <IconGrid
          onpick={(icon) => add(picker.op(icon.code, icon.label))}
          ongrab={(event, icon) =>
            grab(event, () => picker.op(icon.code, icon.label), { className: icon.className })} />
      {/if}
    </div>
  {/if}
</div>

{#if ghost}
  <div
    class="canvas-panel pointer-events-none absolute z-50 grid min-h-11 min-w-14 -translate-x-1/2 -translate-y-1/2 place-items-center px-2 text-lg opacity-90"
    style:left={`${ghost.x}px`}
    style:top={`${ghost.y}px`}>
    {#if ghost.shape}<ShapeIcon shape={ghost.shape} class="h-9 w-12" />
    {:else if ghost.className}<i class={ghost.className}></i>
    {:else if ghost.icon}<EditGlyph icon={ghost.icon} class="size-5" />{/if}
  </div>
{/if}
