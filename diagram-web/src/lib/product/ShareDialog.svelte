<script lang="ts">
  import { base } from '$app/paths';
  import * as Dialog from '$lib/components/ui/dialog';
  import { ApiError } from '$lib/product/api';
  import { auth } from '$lib/product/auth.svelte';
  import { presenceInitials } from '$lib/product/collaboration/presence';
  import type { Diagram, PublicLink, PublicLinkMode, ResourceMember } from '$lib/product/types';
  import RemoveIcon from '~icons/material-symbols/close-rounded';
  import PersonIcon from '~icons/material-symbols/person-add-outline-rounded';
  import PublicIcon from '~icons/material-symbols/public';
  import PrivateIcon from '~icons/material-symbols/public-off';
  import RefreshIcon from '~icons/material-symbols/refresh-rounded';

  interface Props {
    diagram: Diagram;
    open: boolean;
  }

  /** The owner has no role to change. */
  type Person = Pick<ResourceMember, 'displayName' | 'email' | 'userId'> & {
    role?: ResourceMember['role'];
  };

  let { diagram, open = $bindable() }: Props = $props();
  let memberEmail = $state('');
  let memberRole = $state<'editor' | 'viewer'>('viewer');
  let members = $state<ResourceMember[]>([]);
  let membersLoading = $state(false);
  let pendingMemberId = $state<string | null>(null);
  let publicLink = $state<PublicLink | null>(null);
  let publicLoading = $state(false);
  let initializedFor = $state('');
  let message = $state('');
  let messageIsError = $state(false);
  let publicUrl = $derived(
    publicLink && typeof window !== 'undefined'
      ? `${window.location.origin}${base}/share#${publicLink.shareToken}`
      : ''
  );

  /** The owner, who is the one looking at this, and everyone invited. */
  const people = $derived<Person[]>([
    ...(auth.current.user
      ? [
          {
            displayName: auth.current.user.displayName,
            email: auth.current.user.email,
            userId: auth.current.user.id
          }
        ]
      : []),
    ...members.filter((member) => member.userId !== auth.current.user?.id)
  ]);

  const setMessage = (value: string, isError = false): void => {
    message = value;
    messageIsError = isError;
  };

  const loadMembers = async (): Promise<void> => {
    membersLoading = true;
    try {
      members = diagram.folderId
        ? await auth.api.getFolderMembers(diagram.folderId)
        : await auth.api.getDiagramMembers(diagram.id);
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : 'Unable to load access.', true);
    } finally {
      membersLoading = false;
    }
  };

  const loadPublicLink = async (): Promise<void> => {
    publicLoading = true;
    try {
      publicLink = await auth.api.getPublicLink(diagram.id);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) publicLink = null;
      else {
        setMessage(
          caught instanceof ApiError ? caught.message : 'Unable to load public link.',
          true
        );
      }
    } finally {
      publicLoading = false;
    }
  };

  $effect(() => {
    if (!open) {
      initializedFor = '';
      return;
    }
    if (initializedFor === diagram.id) return;
    initializedFor = diagram.id;
    setMessage('');
    void Promise.all([loadMembers(), loadPublicLink()]);
  });

  const addMember = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    if (!memberEmail.trim()) return;
    setMessage('');
    try {
      const input = { email: memberEmail.trim(), role: memberRole };
      if (diagram.folderId) await auth.api.addFolderMember(diagram.folderId, input);
      else await auth.api.addDiagramMember(diagram.id, input);
      memberEmail = '';
      setMessage('Access added.');
      await loadMembers();
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : 'Unable to add access.', true);
    }
  };

  const updateMemberRole = async (member: Person, nextRole: 'editor' | 'viewer'): Promise<void> => {
    if (member.role === nextRole) return;
    pendingMemberId = member.userId;
    setMessage('');
    try {
      const input = { role: nextRole };
      if (diagram.folderId)
        await auth.api.updateFolderMember(diagram.folderId, member.userId, input);
      else await auth.api.updateDiagramMember(diagram.id, member.userId, input);
      setMessage(`${member.displayName}'s role updated to ${nextRole}.`);
      await loadMembers();
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : 'Unable to update access.', true);
      await loadMembers();
    } finally {
      pendingMemberId = null;
    }
  };

  const removeMember = async (member: Person): Promise<void> => {
    if (!confirm(`Remove access for ${member.displayName} (${member.email})?`)) return;
    pendingMemberId = member.userId;
    setMessage('');
    try {
      if (diagram.folderId) await auth.api.deleteFolderMember(diagram.folderId, member.userId);
      else await auth.api.deleteDiagramMember(diagram.id, member.userId);
      setMessage(`Access removed for ${member.displayName}.`);
      await loadMembers();
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : 'Unable to remove access.', true);
    } finally {
      pendingMemberId = null;
    }
  };

  const savePublicLink = async (mode: PublicLinkMode): Promise<void> => {
    publicLoading = true;
    setMessage('');
    try {
      publicLink = await auth.api.upsertPublicLink(diagram.id, mode);
      setMessage(
        publicLink.createdAt === publicLink.updatedAt
          ? 'Public link created.'
          : 'Public link updated.'
      );
    } catch (caught) {
      setMessage(
        caught instanceof ApiError ? caught.message : 'Unable to update public link.',
        true
      );
    } finally {
      publicLoading = false;
    }
  };

  const rotatePublicLink = async (): Promise<void> => {
    if (!confirm('Replace this public link? The current link will stop working immediately.'))
      return;
    publicLoading = true;
    setMessage('');
    try {
      publicLink = await auth.api.rotatePublicLink(diagram.id);
      setMessage('Public link replaced.');
    } catch (caught) {
      setMessage(
        caught instanceof ApiError ? caught.message : 'Unable to replace public link.',
        true
      );
    } finally {
      publicLoading = false;
    }
  };

  const revokePublicLink = async (): Promise<void> => {
    if (!confirm('Turn off public access? Anyone using this link will be disconnected.')) return;
    publicLoading = true;
    setMessage('');
    try {
      await auth.api.revokePublicLink(diagram.id);
      publicLink = null;
      setMessage('Public access turned off.');
    } catch (caught) {
      setMessage(
        caught instanceof ApiError ? caught.message : 'Unable to turn off public access.',
        true
      );
    } finally {
      publicLoading = false;
    }
  };

  const changePublicAccess = async (select: HTMLSelectElement): Promise<void> => {
    if (select.value === 'none') await revokePublicLink();
    else await savePublicLink(select.value as PublicLinkMode);
    // The choice may have been refused, by the user or by the server.
    select.value = publicLink?.mode ?? 'none';
  };

  const copyPublicLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setMessage('Public link copied.');
    } catch {
      setMessage('Unable to copy automatically. Select and copy the link instead.', true);
    }
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="canvas-dialog max-h-[92vh] gap-0 overflow-y-auto p-0! sm:max-w-[39rem]">
    <div class="p-8 sm:p-10 sm:pb-6">
      <Dialog.Title class="truncate pr-8 text-xl leading-7 font-bold"
        >Share “{diagram.title}”</Dialog.Title>

      <form class="mt-6" onsubmit={addMember}>
        <label class="mb-3 block text-sm font-semibold text-[var(--canvas-soft-ink)]" for="invite"
          >Invite people</label>
        <div class="flex flex-wrap gap-2">
          <div
            class="flex h-12 min-w-60 flex-1 items-center gap-3 rounded-lg border-2 border-[var(--canvas-pill-active)] pl-3 focus-within:border-[var(--canvas-teal)]">
            <PersonIcon class="size-6 shrink-0" />
            <input
              id="invite"
              class="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
              type="email"
              placeholder="Enter the email of an account"
              required
              bind:value={memberEmail} />
            <select
              class="h-full cursor-pointer rounded-r-lg bg-[var(--canvas-pill)] px-3 text-sm font-medium"
              aria-label="Role"
              bind:value={memberRole}
              ><option value="viewer">Can view</option><option value="editor">Can edit</option
              ></select>
          </div>
          <button class="canvas-action h-12!" type="submit">Invite</button>
        </div>
      </form>
      {#if diagram.folderId}<p class="mt-2 text-xs text-[var(--canvas-soft-ink)]">
          People you invite can open this folder and all its diagrams.
        </p>{/if}

      <h2 class="mt-8 mb-2 text-sm font-semibold text-[var(--canvas-soft-ink)]">Who has access</h2>
      <ul>
        {#each people as person (person.userId)}
          <li class="flex min-h-14 items-center gap-3 px-2">
            <span
              class="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--canvas-pill)] text-sm font-semibold"
              aria-hidden="true">{presenceInitials(person.displayName)}</span>
            <span class="min-w-0 flex-1"
              ><span class="block truncate text-[15px] font-medium">{person.displayName}</span><span
                class="block truncate text-xs text-[var(--canvas-soft-ink)]">{person.email}</span
              ></span>
            {#if person.role}
              <select
                aria-label={`Role for ${person.displayName}`}
                class="h-9 cursor-pointer rounded-lg bg-transparent px-2 text-sm font-medium hover:bg-[var(--canvas-pill)]"
                value={person.role}
                disabled={pendingMemberId === person.userId}
                onchange={(event) =>
                  updateMemberRole(person, event.currentTarget.value as 'editor' | 'viewer')}
                ><option value="viewer">Can view</option><option value="editor">Can edit</option
                ></select>
              <button
                class="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-[var(--canvas-pill)] disabled:opacity-50"
                disabled={pendingMemberId === person.userId}
                title="Remove access"
                aria-label={`Remove access for ${person.displayName}`}
                onclick={() => removeMember(person)}><RemoveIcon class="size-5" /></button>
            {:else}<span class="px-3 text-sm text-[var(--canvas-soft-ink)]">Owner</span>{/if}
          </li>
        {/each}
      </ul>
      {#if membersLoading && members.length === 0}
        <p class="px-2 py-2 text-sm text-[var(--canvas-soft-ink)]" role="status">Loading access…</p>
      {/if}
    </div>

    <section class="bg-[var(--canvas-menu)] p-8 sm:px-10" aria-label="Public link">
      <div class="flex min-h-12 items-stretch overflow-hidden rounded-lg bg-[var(--canvas-pill)]">
        <div class="flex min-w-0 flex-1 items-center gap-3 px-3 py-2">
          {#if publicLink}<PublicIcon class="size-6 shrink-0" />
          {:else}<PrivateIcon class="size-6 shrink-0" />{/if}
          <span class="min-w-0 flex-1 text-[15px] font-medium">Public link access</span>
          {#if publicLink}
            <button
              class="shrink-0 rounded-md px-2 py-1 text-sm font-medium text-[var(--canvas-teal)] hover:underline"
              aria-label="Copy public link"
              onclick={copyPublicLink}>Copy link</button>
          {/if}
        </div>
        <select
          class="cursor-pointer border-l-2 border-[var(--canvas-menu)] bg-transparent px-3 text-[15px] font-medium hover:bg-[var(--canvas-pill-hover)] disabled:opacity-50"
          aria-label="Public link access"
          disabled={publicLoading}
          value={publicLink?.mode ?? 'none'}
          onchange={(event) => changePublicAccess(event.currentTarget)}
          ><option value="none">No access</option><option value="public_read">Can view</option
          ><option value="public_edit">Can edit</option></select>
      </div>
      {#if publicLink}
        <div class="mt-3 flex gap-2">
          <input
            aria-label="Public diagram link"
            class="h-10 min-w-0 flex-1 rounded-lg border-2 border-[var(--canvas-menu-line)] bg-background px-3 font-mono text-xs"
            readonly
            value={publicUrl}
            onclick={(event) => event.currentTarget.select()} />
          <button
            class="canvas-action soft h-10! px-3!"
            title="Replace the link"
            aria-label="Replace public link"
            disabled={publicLoading}
            onclick={rotatePublicLink}><RefreshIcon class="size-5" /></button>
        </div>
      {/if}
      <p class="mt-3 text-xs text-[var(--canvas-soft-ink)]">
        {publicLink
          ? publicLink.mode === 'public_edit'
            ? 'Anyone with the link can edit this diagram without signing in.'
            : 'Anyone with the link can see this diagram and its live updates without signing in.'
          : 'Only the people above can open this diagram.'}
      </p>
      {#if message}<p
          class={[
            'mt-3 text-sm',
            messageIsError ? 'text-red-700 dark:text-red-300' : 'text-[var(--canvas-teal)]'
          ]}
          role={messageIsError ? 'alert' : 'status'}
          aria-live="polite">
          {message}
        </p>{/if}
    </section>
  </Dialog.Content>
</Dialog.Root>
