<script lang="ts">
  /** What can be done with the diagram as a whole. */
  import type { ResourceRole } from '$lib/product/types';
  import { DropdownMenu } from 'bits-ui';
  import type { Component } from 'svelte';
  import CopyIcon from '~icons/material-symbols/content-copy-outline-rounded';
  import DeleteIcon from '~icons/material-symbols/delete-outline-rounded';
  import MoveIcon from '~icons/material-symbols/drive-file-move-outline-rounded';
  import RenameIcon from '~icons/material-symbols/edit-outline-rounded';
  import FavoriteIcon from '~icons/material-symbols/favorite-outline-rounded';
  import FavoriteFilledIcon from '~icons/material-symbols/favorite-rounded';
  import MoreIcon from '~icons/material-symbols/more-vert';

  let {
    favorite,
    ondelete,
    onduplicate,
    onfavorite,
    onmove,
    onrename,
    role
  }: {
    favorite: boolean;
    ondelete: () => void;
    onduplicate: () => void;
    onfavorite: () => void;
    onmove: () => void;
    onrename: () => void;
    role: ResourceRole;
  } = $props();

  const items = $derived<{ Icon: Component; label: string; run: () => void; shown: boolean }[]>([
    { Icon: RenameIcon, label: 'Rename', run: onrename, shown: role !== 'viewer' },
    { Icon: CopyIcon, label: 'Duplicate', run: onduplicate, shown: true },
    { Icon: MoveIcon, label: 'Move', run: onmove, shown: role !== 'viewer' },
    {
      Icon: favorite ? FavoriteFilledIcon : FavoriteIcon,
      label: favorite ? 'Remove from favorites' : 'Favorite',
      run: onfavorite,
      shown: true
    },
    { Icon: DeleteIcon, label: 'Delete', run: ondelete, shown: role === 'owner' }
  ]);
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger
    class="grid size-9 shrink-0 place-items-center rounded-lg text-[var(--canvas-ink)] hover:bg-[var(--canvas-pill)] focus-visible:outline-2 focus-visible:outline-[var(--canvas-select)] data-[state=open]:bg-[var(--canvas-pill)]"
    aria-label="Diagram menu"
    title="More"><MoreIcon class="size-5" /></DropdownMenu.Trigger>
  <DropdownMenu.Portal>
    <DropdownMenu.Content
      align="start"
      sideOffset={8}
      collisionPadding={8}
      class="canvas-menu z-50 w-52">
      {#each items.filter(({ shown }) => shown) as { Icon, label, run } (label)}
        <DropdownMenu.Item class="canvas-menu-item" onSelect={run}
          ><span class="flex-1">{label}</span><Icon class="size-5" /></DropdownMenu.Item>
      {/each}
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
