<script lang="ts">
  /** Everything around the diagram: other diagrams, help, appearance and the account. */
  import { goto } from '$app/navigation';
  import { base } from '$app/paths';
  import { env } from '$/util/env';
  import { auth } from '$lib/product/auth.svelte';
  import AccountDialog from '$lib/product/AccountDialog.svelte';
  import McpAccessDialog from '$lib/product/McpAccessDialog.svelte';
  import { useWorkspace } from '$lib/product/workspace.svelte';
  import { DropdownMenu } from 'bits-ui';
  import { mode, setMode } from 'mode-watcher';
  import MenuIcon from '~icons/material-symbols/menu-rounded';

  let {
    onduplicate,
    onrename,
    onshortcuts,
    ready,
    renameable,
    workspaceId
  }: {
    onduplicate: () => void;
    onrename: () => void;
    onshortcuts: () => void;
    /** The diagram has been loaded. */
    ready: boolean;
    renameable: boolean;
    workspaceId: string;
  } = $props();

  const workspace = useWorkspace();
  let accountOpen = $state(false);
  let mcpOpen = $state(false);
  const user = $derived(auth.current.user);
  const dark = $derived(mode.current === 'dark');
  const signOut = async (): Promise<void> => {
    await auth.logout();
    await goto(`${base}/login`);
  };
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger
    class="grid size-9 shrink-0 place-items-center rounded-lg text-[var(--canvas-ink)] hover:bg-[var(--canvas-pill)] focus-visible:outline-2 focus-visible:outline-[var(--canvas-select)] data-[state=open]:bg-[var(--canvas-pill-active)]"
    aria-label="Main menu"
    title="Menu"><MenuIcon class="size-6" /></DropdownMenu.Trigger>
  <DropdownMenu.Portal>
    <DropdownMenu.Content
      align="start"
      sideOffset={8}
      collisionPadding={8}
      class="canvas-menu z-50 max-h-[var(--bits-dropdown-menu-content-available-height)] w-64">
      <DropdownMenu.Item class="canvas-menu-item" onSelect={() => workspace.create('diagram')}
        >New diagram</DropdownMenu.Item>
      <DropdownMenu.Item class="canvas-menu-item" disabled={!ready} onSelect={onduplicate}
        >Duplicate</DropdownMenu.Item>
      <DropdownMenu.Item
        class="canvas-menu-item"
        disabled={!ready || !renameable}
        onSelect={onrename}>Rename</DropdownMenu.Item>
      <DropdownMenu.Item class="canvas-menu-item" onSelect={() => workspace.importSql()}
        >Import SQL</DropdownMenu.Item>
      <DropdownMenu.Item class="canvas-menu-item" onSelect={() => (mcpOpen = true)}
        >Connect AI tools</DropdownMenu.Item>
      <DropdownMenu.Item
        class="canvas-menu-item"
        onSelect={() => goto(`${base}/workspace/${workspaceId}`)}>Dashboard</DropdownMenu.Item>
      <DropdownMenu.Item
        class="canvas-menu-item"
        onSelect={() => window.open(env.docsUrl, '_blank', 'noopener')}>Docs</DropdownMenu.Item>
      <DropdownMenu.Item class="canvas-menu-item" disabled={!ready} onSelect={onshortcuts}
        >Keyboard shortcuts</DropdownMenu.Item>
      <DropdownMenu.CheckboxItem
        class="canvas-menu-item"
        checked={dark}
        closeOnSelect={false}
        onCheckedChange={(next) => setMode(next ? 'dark' : 'light')}>
        <span class="flex-1">Dark mode</span>
        <span
          class={[
            'flex h-5 w-9 items-center rounded-full p-0.5 transition-colors',
            dark ? 'bg-[var(--canvas-teal)]' : 'bg-[var(--canvas-pill-active)]'
          ]}
          aria-hidden="true"
          ><span
            class={['size-4 rounded-full bg-white transition-transform', dark && 'translate-x-4']}
          ></span
          ></span>
      </DropdownMenu.CheckboxItem>
      <div
        class="canvas-menu-note flex items-center gap-3 bg-[var(--canvas-pill)] px-4 py-3 text-sm">
        <span
          class="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--canvas-solid)] text-xs font-semibold text-[var(--canvas-solid-ink)] uppercase"
          aria-hidden="true">{user?.displayName.trim()[0] ?? ''}</span>
        <span class="min-w-0">
          <span class="block truncate font-medium">{user?.displayName ?? ''}</span>
          <span class="block truncate text-xs text-[var(--canvas-teal)]">{user?.email ?? ''}</span>
        </span>
      </div>
      <DropdownMenu.Item class="canvas-menu-item" onSelect={() => (accountOpen = true)}
        >Account settings</DropdownMenu.Item>
      <DropdownMenu.Item class="canvas-menu-item" onSelect={signOut}>Sign out</DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>

<AccountDialog bind:open={accountOpen} />
<McpAccessDialog bind:open={mcpOpen} />
