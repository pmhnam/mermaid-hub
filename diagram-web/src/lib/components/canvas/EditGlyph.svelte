<script lang="ts">
  /** Icon components for the icon names used by the diagram adapters. */
  import type { EditIcon } from '$/visual/edit/types';
  import AddIcon from '~icons/material-symbols/add';
  import ArrowIcon from '~icons/material-symbols/arrows-outward-rounded';
  import ShapeIcon from '~icons/material-symbols/category-outline';
  import SizeIcon from '~icons/material-symbols/aspect-ratio-outline-rounded';
  import ShapesIcon from '~icons/material-symbols/category-search-outline-rounded';
  import CircleIcon from '~icons/material-symbols/circle-outline';
  import CloudIcon from '~icons/material-symbols/cloud-outline';
  import CopyIcon from '~icons/material-symbols/content-copy-outline';
  import RectangleIcon from '~icons/material-symbols/crop-16-9';
  import DeleteIcon from '~icons/material-symbols/delete-outline';
  import FillIcon from '~icons/material-symbols/format-color-fill';
  import TextColorIcon from '~icons/material-symbols/format-color-text';
  import BrushIcon from '~icons/material-symbols/brush-outline';
  import FunctionIcon from '~icons/material-symbols/function';
  import ImageIcon from '~icons/material-symbols/image-outline-rounded';
  import KeyIcon from '~icons/material-symbols/key-outline';
  import PersonIcon from '~icons/material-symbols/person-outline';
  import PlayIcon from '~icons/material-symbols/play-arrow-outline';
  import ReplayIcon from '~icons/material-symbols/replay';
  import NoteIcon from '~icons/material-symbols/sticky-note-2-outline';
  import StopIcon from '~icons/material-symbols/stop-outline';
  import SwapIcon from '~icons/material-symbols/swap-horiz-rounded';
  import TableIcon from '~icons/material-symbols/table-chart-outline';
  import TextIcon from '~icons/material-symbols/text-fields';
  import LineIcon from '~icons/material-symbols/drag-handle-rounded';
  import ConnectIcon from '~icons/material-symbols/add-link-rounded';
  import TextBoxIcon from '~icons/material-symbols/font-download-outline-sharp';
  import BorderIcon from '~icons/mdi/border-color';
  import EmojiIcon from '~icons/mdi/emoticon-outline';
  import GroupIcon from '~icons/material-symbols/picture-in-picture-center-outline';
  import DiamondIcon from '~icons/mdi/rhombus-outline';
  import UngroupIcon from '~icons/mdi/ungroup';

  let { class: className, icon }: { class?: string; icon: EditIcon } = $props();

  const icons: Record<EditIcon, typeof AddIcon> = {
    add: AddIcon,
    arrow: ArrowIcon,
    border: BorderIcon,
    brush: BrushIcon,
    circle: CircleIcon,
    cloud: CloudIcon,
    connect: ConnectIcon,
    copy: CopyIcon,
    delete: DeleteIcon,
    diamond: DiamondIcon,
    emoji: EmojiIcon,
    fill: FillIcon,
    function: FunctionIcon,
    group: GroupIcon,
    image: ImageIcon,
    key: KeyIcon,
    line: LineIcon,
    note: NoteIcon,
    person: PersonIcon,
    play: PlayIcon,
    rectangle: RectangleIcon,
    replay: ReplayIcon,
    shape: ShapeIcon,
    shapes: ShapesIcon,
    size: SizeIcon,
    stop: StopIcon,
    subgraph: GroupIcon,
    swap: SwapIcon,
    table: TableIcon,
    text: TextIcon,
    textBox: TextBoxIcon,
    textColor: TextColorIcon,
    ungroup: UngroupIcon
  };
  const Icon = $derived(icons[icon]);
</script>

<Icon class={className} />
