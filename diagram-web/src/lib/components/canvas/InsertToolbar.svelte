<script lang="ts">
  /**
   * Elements that can be added to the diagram. Pressing one adds it where the automatic
   * layout puts it; dragging one onto the canvas puts it where it is dropped.
   */
  import type { EditIcon, EditOp, PaletteItem } from '$/visual/edit/types';
  import { onDestroy } from 'svelte';
  import EditGlyph from './EditGlyph.svelte';
  import IconGrid from './IconGrid.svelte';
  import ImagePicker from './ImagePicker.svelte';
  import ShapeGrid from './ShapeGrid.svelte';
  import ShapeIcon from './ShapeIcon.svelte';

  type Picker = NonNullable<PaletteItem['picker']>;
  type ShapePicker = Extract<Picker, { kind: 'shapes' }>;
  type IconPicker = Extract<Picker, { kind: 'icons' }>;
  type PicturePicker = Extract<Picker, { kind: 'image' }>;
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
    class="canvas-bar palette pointer-events-auto flex flex-col p-1"
    role="toolbar"
    aria-orientation="vertical"
    aria-label="Add to diagram">
    {#each items as item (item.id)}
      <button
        class="canvas-button"
        class:cursor-grab={item.op}
        title={item.label}
        aria-label={item.label}
        aria-haspopup={item.picker ? 'dialog' : undefined}
        aria-expanded={item.picker ? openId === item.id : undefined}
        {disabled}
        onpointerdown={(event) => {
          if (item.op) grab(event, () => item.op, { icon: item.icon });
        }}
        onclick={() => {
          if (item.picker) openId = openId === item.id ? null : item.id;
          else add(item.op);
        }}>
        <EditGlyph icon={item.icon} class="size-[22px]" />
        <span class="caption">{item.caption ?? item.label.replace(/^Add /, '')}</span>
      </button>
    {/each}
  </div>

  {#if open?.picker}
    <div
      class="canvas-panel pointer-events-auto absolute top-1/2 left-full ml-2 max-h-[min(30rem,75cqh)] w-72 max-w-[calc(100vw-6rem)] -translate-y-1/2 overflow-y-auto p-3"
      role="dialog"
      aria-label={open.label}>
      {#if open.picker.kind === 'shapes'}
        {@const picker = open.picker as ShapePicker}
        <ShapeGrid
          onpick={(shape) => add(picker.op(shape))}
          ongrab={(event, shape) => grab(event, () => picker.op(shape), { shape })} />
      {:else if open.picker.kind === 'image'}
        {@const picker = open.picker as PicturePicker}
        <ImagePicker onpick={(url) => add(picker.op(url))} />
      {:else}
        {@const picker = open.picker as IconPicker}
        <IconGrid
          onpick={(icon) => add(picker.op(icon.code, icon.label))}
          ongrab={(event, icon) =>
            grab(event, () => picker.op(icon.code, icon.label), { className: icon.className })} />
      {/if}
      {#if open.picker.kind !== 'image'}
        <p class="mt-2 border-t pt-2 text-center text-[11px] text-muted-foreground">
          Click to add, or drag onto the canvas
        </p>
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

<style>
  .palette .canvas-button {
    width: 2.625rem;
    height: 2.75rem;
  }
  .caption {
    display: none;
  }
  /* Large cards with their name, where there is room for them. */
  @container (min-width: 62rem) and (min-height: 38rem) {
    .palette {
      gap: 0.375rem;
      border-radius: 1rem;
      padding: 0.375rem;
    }
    .palette .canvas-button {
      flex-direction: column;
      gap: 0.625rem;
      border: 1px solid var(--canvas-bar-border);
      border-radius: 0.75rem;
      width: 5rem;
      height: 5rem;
    }
    .caption {
      display: block;
      max-width: 100%;
      overflow: hidden;
      color: var(--muted-foreground);
      font-size: 0.75rem;
      line-height: 1rem;
      text-overflow: ellipsis;
    }
  }
  @container (max-width: 40rem) or (max-height: 26rem) {
    .palette .canvas-button {
      width: 2.125rem;
      height: 2.125rem;
    }
  }
</style>
