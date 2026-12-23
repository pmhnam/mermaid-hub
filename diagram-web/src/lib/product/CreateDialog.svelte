<script lang="ts">
  import { Button } from '$/components/ui/button';
  import * as Dialog from '$/components/ui/dialog';
  import { Input } from '$/components/ui/input';
  import DiagramThumbnail from './DiagramThumbnail.svelte';
  import { diagramTemplates } from './templates';
  import type { Folder } from './types';
  import { folderPath } from './tree';

  export interface Creation {
    code: string;
    config: string;
    folderId?: string;
    name: string;
  }
  let {
    folderId = '',
    folders,
    kind,
    onclose,
    oncreate
  }: {
    folderId?: string;
    folders: Folder[];
    kind: 'diagram' | 'folder';
    onclose: () => void;
    /** Resolves with what went wrong, if anything. */
    oncreate: (creation: Creation) => Promise<string | undefined>;
  } = $props();

  const templates = diagramTemplates();
  let template = $state(templates[0]);
  let name = $state('');
  let error = $state('');
  let creating = $state(false);
  // svelte-ignore state_referenced_locally
  let parent = $state(folderId);

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    if (!name.trim()) {
      error = `Enter a ${kind === 'folder' ? 'folder name' : 'diagram title'}.`;
      return;
    }
    creating = true;
    error = '';
    error =
      (await oncreate({
        code: template.code,
        config: template.config,
        folderId: parent || undefined,
        name: name.trim()
      })) ?? '';
    creating = false;
  };
</script>

<Dialog.Root
  open
  onOpenChange={(open) => {
    if (!open) onclose();
  }}>
  <Dialog.Content
    class={kind === 'diagram'
      ? 'flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl'
      : 'sm:max-w-md'}>
    <form class={kind === 'diagram' ? 'flex min-h-0 flex-col' : 'space-y-4'} onsubmit={submit}>
      <Dialog.Header class={kind === 'diagram' ? 'border-b px-5 py-4' : undefined}>
        <Dialog.Title>{kind === 'folder' ? 'New folder' : 'New diagram'}</Dialog.Title>
        <Dialog.Description>
          {kind === 'folder'
            ? 'Folders keep related diagrams together.'
            : 'Pick a starting point. Everything can be changed on the canvas later.'}
        </Dialog.Description>
      </Dialog.Header>
      <div
        class={kind === 'diagram' ? 'grid gap-3 border-b px-5 py-4 sm:grid-cols-2' : 'space-y-4'}>
        <div class="space-y-1.5">
          <label for="new-item-name" class="block text-xs font-medium">
            {kind === 'folder' ? 'Folder name' : 'Diagram title'}
          </label>
          <Input
            id="new-item-name"
            maxlength={kind === 'folder' ? 120 : 160}
            required
            autofocus
            autocomplete="off"
            bind:value={name} />
        </div>
        {#if folders.length}
          <div class="space-y-1.5">
            <label for="new-item-folder" class="block text-xs font-medium">
              {kind === 'folder' ? 'Parent folder' : 'Folder'}
            </label>
            <select
              id="new-item-folder"
              class="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              bind:value={parent}>
              <option value="">Workspace root</option>
              {#each folders as folder (folder.id)}
                <option value={folder.id}
                  >{folderPath(folders, folder.id)
                    .map((item) => item.name)
                    .join(' / ')}</option>
              {/each}
            </select>
          </div>
        {/if}
      </div>
      {#if kind === 'diagram'}
        <div class="min-h-0 overflow-y-auto px-5 py-4">
          <div
            class="grid grid-cols-2 gap-3 sm:grid-cols-4"
            role="radiogroup"
            aria-label="Template">
            {#each templates as option (option.id)}
              <label
                class="cursor-pointer overflow-hidden rounded-lg border bg-card hover:border-[var(--canvas-select)] has-checked:border-[var(--canvas-select)] has-checked:ring-2 has-checked:ring-[var(--canvas-select)]/30 has-focus-visible:outline-2">
                <input
                  class="sr-only"
                  type="radio"
                  name="template"
                  value={option.id}
                  checked={template.id === option.id}
                  onchange={() => (template = option)} />
                <DiagramThumbnail class="h-24" source={option} />
                <span class="block truncate border-t px-2 py-1.5 text-xs font-medium"
                  >{option.name}</span>
              </label>
            {/each}
          </div>
        </div>
      {/if}
      {#if error}<p class="px-5 pt-2 text-sm text-destructive" role="alert">{error}</p>{/if}
      <Dialog.Footer class={kind === 'diagram' ? 'border-t px-5 py-3' : undefined}>
        <Button type="button" variant="ghost" onclick={onclose}>Cancel</Button>
        <Button type="submit" disabled={creating}>Create</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
