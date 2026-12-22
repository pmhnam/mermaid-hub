<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Input } from '$lib/components/ui/input';
  import { ApiError } from '$lib/product/api';
  import { auth } from '$lib/product/auth.svelte';
  import { mcpClaudeCommand, mcpClientConfig, mcpEndpoint } from '$lib/product/mcp';
  import type { AccessToken } from '$lib/product/types';
  import CopyIcon from '~icons/material-symbols/content-copy-outline-rounded';

  let { open = $bindable() }: { open: boolean } = $props();
  let tokens = $state<AccessToken[]>([]);
  let loading = $state(false);
  let pending = $state(false);
  let name = $state('');
  let expiry = $state('90');
  let secret = $state('');
  let message = $state('');
  let messageIsError = $state(false);
  let initialized = false;

  let setup = $derived.by(() => {
    if (!secret) return [];
    const endpoint = mcpEndpoint(import.meta.env.MERMAID_API_URL, window.location.origin);
    return [
      { label: 'Claude Code', value: mcpClaudeCommand(endpoint, secret) },
      { label: 'Cursor and other clients (mcp.json)', value: mcpClientConfig(endpoint, secret) }
    ];
  });

  const setMessage = (value: string, isError = false): void => {
    message = value;
    messageIsError = isError;
  };

  const report = (caught: unknown, fallback: string): void =>
    setMessage(caught instanceof ApiError ? caught.message : fallback, true);

  const loadTokens = async (): Promise<void> => {
    loading = true;
    try {
      tokens = await auth.api.getAccessTokens();
    } catch (caught) {
      report(caught, 'Unable to load tokens.');
    } finally {
      loading = false;
    }
  };

  $effect(() => {
    if (!open) {
      initialized = false;
      secret = '';
      return;
    }
    if (initialized) return;
    initialized = true;
    setMessage('');
    void loadTokens();
  });

  const createToken = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    if (!name.trim()) return;
    pending = true;
    setMessage('');
    try {
      const { token, ...created } = await auth.api.createAccessToken({
        expiresInDays: expiry === 'never' ? null : Number(expiry),
        name: name.trim()
      });
      secret = token;
      tokens = [created, ...tokens];
      name = '';
    } catch (caught) {
      report(caught, 'Unable to create a token.');
    } finally {
      pending = false;
    }
  };

  const revokeToken = async (token: AccessToken): Promise<void> => {
    if (!confirm(`Revoke "${token.name}"? Clients using it lose access immediately.`)) return;
    pending = true;
    setMessage('');
    try {
      await auth.api.deleteAccessToken(token.id);
      tokens = tokens.filter(({ id }) => id !== token.id);
      setMessage(`Revoked "${token.name}".`);
    } catch (caught) {
      report(caught, 'Unable to revoke this token.');
    } finally {
      pending = false;
    }
  };

  const copy = async (value: string, label: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(`${label} copied.`);
    } catch {
      setMessage('Unable to copy automatically. Select and copy the text instead.', true);
    }
  };

  const formatDate = (value: string): string => new Date(value).toLocaleDateString();

  const describe = ({ expiresAt, lastUsedAt }: AccessToken): string => {
    const expired = expiresAt !== null && new Date(expiresAt) <= new Date();
    const expiryText = expiresAt
      ? `${expired ? 'Expired' : 'Expires'} ${formatDate(expiresAt)}`
      : 'Never expires';
    return `${expiryText} · ${lastUsedAt ? `Last used ${formatDate(lastUsedAt)}` : 'Not used yet'}`;
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
    <Dialog.Header>
      <Dialog.Title class="text-xl">Connect AI tools</Dialog.Title>
      <Dialog.Description>
        Claude, Cursor and other MCP clients can read and edit your diagrams with an access token. A
        token has the same access as you, except deleting and sharing.
      </Dialog.Description>
    </Dialog.Header>

    <form class="flex flex-wrap items-end gap-3" onsubmit={createToken}>
      <label class="min-w-48 flex-1 text-sm font-medium"
        >Token name<Input
          class="mt-1"
          required
          maxlength={80}
          placeholder="Claude Code on my laptop"
          bind:value={name} /></label>
      <label class="text-sm font-medium"
        >Expires<select
          class="mt-1 block h-9 rounded-md border border-input bg-background px-3 text-foreground"
          bind:value={expiry}
          ><option value="30">In 30 days</option><option value="90">In 90 days</option><option
            value="365">In 1 year</option
          ><option value="never">Never</option></select
        ></label>
      <Button type="submit" disabled={pending}>Create token</Button>
    </form>

    {#if secret}
      <section
        class="min-w-0 space-y-3 rounded-xl border bg-muted/40 p-4"
        aria-labelledby="mcp-setup-heading">
        <div>
          <h2 id="mcp-setup-heading" class="font-semibold">Copy your setup now</h2>
          <p class="mt-1 text-sm text-muted-foreground">
            It contains the token, which is not shown again after you close this window.
          </p>
        </div>
        {#each setup as { label, value } (label)}
          <div>
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-medium">{label}</h3>
              <Button
                variant="outline"
                size="icon"
                aria-label={`Copy setup for ${label}`}
                onclick={() => copy(value, 'Setup')}><CopyIcon /></Button>
            </div>
            <pre
              class="mt-1 rounded-md border bg-background p-3 font-mono text-xs break-all whitespace-pre-wrap">{value}</pre>
          </div>
        {/each}
      </section>
    {/if}

    <section class="border-t pt-4" aria-labelledby="mcp-tokens-heading">
      <h2 id="mcp-tokens-heading" class="font-semibold">Your tokens</h2>
      {#if loading && tokens.length === 0}
        <p class="mt-2 text-sm text-muted-foreground" role="status">Loading tokens...</p>
      {:else if tokens.length === 0}
        <p class="mt-2 text-sm text-muted-foreground">No tokens yet.</p>
      {:else}
        <ul class="mt-2 divide-y divide-border">
          {#each tokens as token (token.id)}
            <li class="flex flex-wrap items-center gap-3 py-3">
              <div class="min-w-48 flex-1">
                <p class="text-sm font-medium break-words">{token.name}</p>
                <p class="text-xs text-muted-foreground">{describe(token)}</p>
              </div>
              <Button
                variant="destructive"
                size="sm"
                disabled={pending}
                aria-label={`Revoke ${token.name}`}
                onclick={() => revokeToken(token)}>Revoke</Button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    {#if message}<p
        class={[
          'text-sm',
          messageIsError ? 'text-red-700 dark:text-red-300' : 'text-muted-foreground'
        ]}
        role={messageIsError ? 'alert' : 'status'}
        aria-live="polite">
        {message}
      </p>{/if}
  </Dialog.Content>
</Dialog.Root>
