<script lang="ts">
  /** Icon components for the icon names used by the diagram adapters. */
  import type { EditIcon } from '$/visual/edit/types';
  import AddIcon from '~icons/material-symbols/add';
  import ArrowIcon from '~icons/material-symbols/arrow-right-alt';
  import ShapeIcon from '~icons/material-symbols/category-outline';
  import CircleIcon from '~icons/material-symbols/circle-outline';
  import CopyIcon from '~icons/material-symbols/content-copy-outline';
  import RectangleIcon from '~icons/material-symbols/crop-16-9';
  import DeleteIcon from '~icons/material-symbols/delete-outline';
  import FillIcon from '~icons/material-symbols/format-color-fill';
  import TextColorIcon from '~icons/material-symbols/format-color-text';
  import BrushIcon from '~icons/material-symbols/format-paint-outline';
  import FunctionIcon from '~icons/material-symbols/function';
  import KeyIcon from '~icons/material-symbols/key-outline';
  import PersonIcon from '~icons/material-symbols/person-outline';
  import PlayIcon from '~icons/material-symbols/play-arrow-outline';
  import ReplayIcon from '~icons/material-symbols/replay';
  import NoteIcon from '~icons/material-symbols/sticky-note-2-outline';
  import StopIcon from '~icons/material-symbols/stop-outline';
  import SwapIcon from '~icons/material-symbols/swap-horiz';
  import TableIcon from '~icons/material-symbols/table-chart-outline';
  import TextIcon from '~icons/material-symbols/text-fields';
  import LineIcon from '~icons/material-symbols/timeline';
  import ConnectIcon from '~icons/material-symbols/trending-flat';
  import BorderIcon from '~icons/mdi/border-color';
  import EmojiIcon from '~icons/mdi/emoticon-outline';
  import GroupIcon from '~icons/mdi/select-group';
  import DiamondIcon from '~icons/mdi/rhombus-outline';
  import UngroupIcon from '~icons/mdi/ungroup';

  let { class: className, icon }: { class?: string; icon: EditIcon } = $props();

  const icons: Record<EditIcon, typeof AddIcon> = {
    add: AddIcon,
    arrow: ArrowIcon,
    border: BorderIcon,
    brush: BrushIcon,
    circle: CircleIcon,
    connect: ConnectIcon,
    copy: CopyIcon,
    delete: DeleteIcon,
    diamond: DiamondIcon,
    emoji: EmojiIcon,
    fill: FillIcon,
    function: FunctionIcon,
    group: GroupIcon,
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
    text: TextIcon,
    textColor: TextColorIcon,
    ungroup: UngroupIcon
  };
  const Icon = $derived(icons[icon]);
</script>

<Icon class={className} />
