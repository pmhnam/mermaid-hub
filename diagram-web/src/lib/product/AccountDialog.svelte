<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import * as Dialog from '$lib/components/ui/dialog';
  import { ApiError, googleRedirectKey } from '$lib/product/api';
  import { auth } from '$lib/product/auth.svelte';
  import type { GoogleLink } from '$lib/product/types';
  import GoogleIcon from '~icons/logos/google-icon';

  let { open = $bindable() }: { open: boolean } = $props();
  let google = $state<GoogleLink | null>(null);
  let connecting = $state(false);
  let error = $state('');

  const report = (caught: unknown, fallback: string): void => {
    error = caught instanceof ApiError ? caught.message : fallback;
  };

  const load = async (): Promise<void> => {
    connecting = false;
    error = '';
    try {
      google = await auth.api.getGoogleLink();
    } catch (caught) {
      report(caught, 'Unable to check your Google sign-in.');
    }
  };

  $effect(() => {
    if (open) void load();
  });

  const connect = async (): Promise<void> => {
    connecting = true;
    error = '';
    try {
      const { url } = await auth.api.startGoogleLink();
      const { hash, pathname, search } = window.location;
      sessionStorage.setItem(googleRedirectKey, `${pathname}${search}${hash}`);
      window.location.assign(url);
    } catch (caught) {
      connecting = false;
      report(caught, 'Unable to open Google. Try again.');
    }
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title class="text-xl">Account settings</Dialog.Title>
      <Dialog.Description class="break-words">
        {auth.current.user?.displayName ?? ''} · {auth.current.user?.email ?? ''}
      </Dialog.Description>
    </Dialog.Header>

    <section class="flex items-center gap-3 rounded-xl border p-4" aria-labelledby="google-heading">
      <GoogleIcon class="size-5 shrink-0" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <h2 id="google-heading" class="text-sm font-medium">Google sign-in</h2>
        <p class="text-xs text-muted-foreground" role="status">
          {#if google?.linked}
            Connected. You can sign in with Google.
          {:else if google?.available}
            Sign in with Google as well as with your password.
          {:else if google}
            Not available on this server.
          {:else if !error}
            Checking…
          {/if}
        </p>
      </div>
      {#if google?.available && !google.linked}
        <Button size="sm" variant="outline" disabled={connecting} onclick={connect}>
          {connecting ? 'Opening Google…' : 'Connect Google'}
        </Button>
      {/if}
    </section>

    {#if error}<p class="text-sm text-red-700 dark:text-red-300" role="alert">{error}</p>{/if}
  </Dialog.Content>
</Dialog.Root>
