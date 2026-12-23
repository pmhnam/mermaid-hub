<script lang="ts">
  import * as Dialog from '$/components/ui/dialog';

  let { open = $bindable() }: { open: boolean } = $props();

  const mac = /mac|iphone|ipad/i.test(navigator.userAgent);
  const key = mac ? '⌘' : 'Ctrl';
  const groups: { name: string; shortcuts: [label: string, ...keys: string[]][] }[] = [
    {
      name: 'Edit',
      shortcuts: [
        ['Edit text', 'Enter'],
        ['Add a shape', 'Double-click'],
        ['Duplicate', key, 'D'],
        ['Group selection', key, 'G'],
        ['Delete', 'Delete'],
        ['Undo', key, 'Z'],
        ['Redo', key, 'Shift', 'Z']
      ]
    },
    {
      name: 'Select and move',
      shortcuts: [
        ['Add to selection', 'Shift', 'Click'],
        ['Select all', key, 'A'],
        ['Move a little', 'Arrow keys'],
        ['Move further', 'Shift', 'Arrow keys'],
        ['Clear selection', 'Esc']
      ]
    },
    {
      name: 'View',
      shortcuts: [
        ['Pan', 'Space', 'Drag'],
        ['Hand tool', 'H'],
        ['Select tool', 'V'],
        ['Commands', key, 'K'],
        ['Properties', 'F2'],
        ['Keyboard shortcuts', '?']
      ]
    }
  ];
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
    <Dialog.Header>
      <Dialog.Title>Keyboard shortcuts</Dialog.Title>
      <Dialog.Description>They work while the pointer is over the canvas.</Dialog.Description>
    </Dialog.Header>
    <div class="grid gap-6 sm:grid-cols-3">
      {#each groups as group (group.name)}
        <section>
          <h3 class="mb-2 text-sm font-semibold">{group.name}</h3>
          <dl class="space-y-2 text-xs">
            {#each group.shortcuts as [label, ...keys] (label)}
              <div class="flex items-center justify-between gap-2">
                <dt class="text-muted-foreground">{label}</dt>
                <dd class="flex shrink-0 gap-1">
                  {#each keys as name (name)}<kbd
                      class="rounded border bg-muted px-1.5 py-0.5 font-sans text-[11px]"
                      >{name}</kbd
                    >{/each}
                </dd>
              </div>
            {/each}
          </dl>
        </section>
      {/each}
    </div>
  </Dialog.Content>
</Dialog.Root>
