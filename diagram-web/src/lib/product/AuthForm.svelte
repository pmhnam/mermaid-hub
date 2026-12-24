<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { auth } from '$lib/product/auth.svelte';
  import { ApiError, googleRedirectKey } from '$lib/product/api';
  import { base, resolve } from '$app/paths';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import GoogleIcon from '~icons/logos/google-icon';

  const { mode }: { mode: 'login' | 'register' } = $props();
  const isRegister = $derived(mode === 'register');
  let displayName = $state('');
  let email = $state('');
  let password = $state('');
  let error = $state('');
  let submitting = $state(false);
  let googleEnabled = $state(false);
  let googleStarting = $state(false);
  let returnDestination = $state<string | null>(null);
  /** What came of connecting Google to the account that is signed in. */
  let linkResult = $state<string | null>(null);
  const linkProblems: Record<string, string> = {
    link_cancelled: 'You cancelled at Google, so your account has not changed.',
    link_taken: 'This Google account already belongs to another account. Choose a different one.'
  };

  type ProductDestination =
    | { diagramId?: string; kind: 'workspace'; workspaceId: string }
    | { kind: 'edit' | 'import'; state: string };

  const productDestination = (value: string | null): ProductDestination | null => {
    if (!value) return null;
    const destination = new URL(value, window.location.origin);
    if (destination.origin !== window.location.origin) return null;
    const pathWithoutBase = destination.pathname.slice(base.length);
    const pathname = pathWithoutBase.startsWith('/') ? pathWithoutBase : `/${pathWithoutBase}`;
    const diagramMatch = /^\/workspace\/([^/]+)\/diagram\/([^/]+)$/.exec(pathname);
    if (diagramMatch) {
      return { diagramId: diagramMatch[2], kind: 'workspace', workspaceId: diagramMatch[1] };
    }
    const workspaceMatch = /^\/workspace\/([^/]+)$/.exec(pathname);
    if (workspaceMatch) return { kind: 'workspace', workspaceId: workspaceMatch[1] };
    if (pathname === '/import') return { kind: 'import', state: destination.hash.slice(1) };
    if (pathname === '/edit') return { kind: 'edit', state: destination.hash.slice(1) };
    return null;
  };

  const continueToProduct = async (): Promise<void> => {
    const redirect = productDestination(page.url.searchParams.get('redirect') ?? returnDestination);
    if (redirect?.kind === 'import' || redirect?.kind === 'edit') {
      await goto(`${base}/${redirect.kind}${redirect.state ? `#${redirect.state}` : ''}`);
      return;
    }
    if (redirect?.kind === 'workspace') {
      await goto(
        redirect.diagramId
          ? resolve('/workspace/[workspaceId]/diagram/[diagramId]', {
              diagramId: redirect.diagramId,
              workspaceId: redirect.workspaceId
            })
          : resolve('/workspace/[workspaceId]', { workspaceId: redirect.workspaceId })
      );
      return;
    }
    const workspaces = await auth.api.getWorkspaces();
    if (workspaces[0]) await goto(`${base}/workspace/${workspaces[0].id}`);
    else error = 'Your account does not have a workspace yet.';
  };

  onMount(async () => {
    const googleResult = page.url.searchParams.get('google');
    if (googleResult) {
      returnDestination = sessionStorage.getItem(googleRedirectKey);
      sessionStorage.removeItem(googleRedirectKey);
      if (googleResult.startsWith('link')) linkResult = googleResult;
      else if (googleResult !== 'success') {
        error =
          googleResult === 'cancelled'
            ? 'Google sign-in was cancelled. You can try again or sign in with email.'
            : googleResult === 'account_exists'
              ? 'An account with this email already exists. Sign in with your password, then connect Google in Account settings.'
              : 'Google sign-in could not be completed. Please try again.';
      }
    }
    void auth.api
      .getAuthProviders()
      .then((providers) => {
        googleEnabled = providers.google;
      })
      .catch(() => {
        googleEnabled = false;
      });
    await auth.initialize();
    if (auth.current.status !== 'authenticated') linkResult = null;
    if (linkResult) return;
    if (auth.current.status === 'authenticated') await continueToProduct();
    else if (googleResult === 'success')
      error = 'Unable to restore your Google session. Please try again.';
  });

  const signInWithGoogle = (): void => {
    if (submitting || googleStarting) return;
    const redirect = page.url.searchParams.get('redirect') ?? returnDestination;
    if (redirect) sessionStorage.setItem(googleRedirectKey, redirect);
    else sessionStorage.removeItem(googleRedirectKey);
    googleStarting = true;
    window.location.assign(auth.api.googleSignInUrl());
  };

  const submit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    if (!form.reportValidity()) return;
    if (isRegister && !displayName.trim()) {
      error = 'Enter a display name.';
      return;
    }
    error = '';
    submitting = true;
    try {
      const credentials = { email: email.trim().toLowerCase(), password };
      if (isRegister) {
        await auth.register({ ...credentials, displayName: displayName.trim() });
      } else {
        await auth.login(credentials);
      }
      await continueToProduct();
    } catch (caught) {
      error =
        caught instanceof ApiError ? caught.message : 'Unable to reach the service. Try again.';
    } finally {
      submitting = false;
    }
  };
</script>

<svelte:head>
  <title>{isRegister ? 'Create account' : 'Sign in'} | Mermaid Workspace</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="relative grid min-h-dvh overflow-auto bg-slate-950 lg:grid-cols-[1.1fr_0.9fr]">
  <section
    class="relative hidden min-h-dvh overflow-hidden border-r border-white/10 bg-[radial-gradient(circle_at_15%_20%,rgba(244,63,94,0.24),transparent_32%),radial-gradient(circle_at_80%_70%,rgba(56,189,248,0.18),transparent_38%)] p-12 text-white lg:flex lg:flex-col lg:justify-between">
    <a class="text-lg font-semibold tracking-tight" href={`${base}/edit`}>Mermaid</a>
    <div class="max-w-xl">
      <p class="mb-5 font-mono text-xs tracking-[0.28em] text-rose-300 uppercase">
        Workspace edition
      </p>
      <h1 class="text-5xl leading-[1.05] font-semibold tracking-[-0.045em]">
        Diagrams that stay<br />with your team.
      </h1>
      <p class="mt-6 max-w-md text-base leading-7 text-slate-300">
        Organize Mermaid documents, keep changes persisted, and move from a blank canvas to a shared
        system map.
      </p>
    </div>
    <p class="text-sm text-slate-400">
      The open Mermaid editor remains available without an account.
    </p>
  </section>

  <main class="flex min-h-dvh items-center justify-center bg-slate-50 px-5 py-12 text-slate-950">
    <div class="w-full max-w-md">
      <a class="mb-10 inline-block text-lg font-semibold lg:hidden" href={`${base}/edit`}
        >Mermaid</a>
      {#if linkResult}
        {@render linked(linkResult)}
      {:else}
        {@render credentials()}
      {/if}
    </div>
  </main>
</div>

{#snippet problem()}
  {#if error}
    <p
      class="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
      role="alert">
      {error}
    </p>
  {/if}
{/snippet}

{#snippet linked(result: string)}
  <p class="font-mono text-xs tracking-[0.22em] text-rose-600 uppercase">Account settings</p>
  <h2 class="mt-3 text-3xl font-semibold tracking-tight">
    {result === 'linked' ? 'Google is connected' : 'Google was not connected'}
  </h2>
  <p class="mt-3 mb-8 text-sm leading-6 text-slate-600" role="status">
    {result === 'linked'
      ? 'You can now sign in with Google or with your password.'
      : (linkProblems[result] ?? 'Google could not be verified. Try again from Account settings.')}
  </p>
  {@render problem()}
  <Button
    class="mt-2 h-11 w-full bg-slate-950 text-white hover:bg-slate-800"
    onclick={continueToProduct}>Continue</Button>
{/snippet}

{#snippet credentials()}
  <p class="font-mono text-xs tracking-[0.22em] text-rose-600 uppercase">
    {isRegister ? 'Start a workspace' : 'Welcome back'}
  </p>
  <h2 class="mt-3 text-3xl font-semibold tracking-tight">
    {isRegister ? 'Create your account' : 'Sign in to your workspace'}
  </h2>
  <p class="mt-3 text-sm leading-6 text-slate-600">
    {isRegister
      ? 'Your personal workspace is created automatically.'
      : 'Continue editing your saved Mermaid diagrams.'}
  </p>

  {#if googleEnabled}
    <Button
      class="mt-8 h-11 w-full gap-3 border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
      variant="outline"
      disabled={submitting || googleStarting}
      onclick={signInWithGoogle}>
      <GoogleIcon class="size-5" />
      {googleStarting ? 'Opening Google…' : 'Continue with Google'}
    </Button>
    <div class="mt-6 flex items-center gap-3 text-xs text-slate-500">
      <span class="h-px flex-1 bg-slate-200"></span>or continue with email<span
        class="h-px flex-1 bg-slate-200"></span>
    </div>
  {/if}
  <form class="mt-8 space-y-5" onsubmit={submit} novalidate>
    {#if isRegister}
      <div class="space-y-2">
        <label for="display-name" class="text-sm font-medium">Display name</label>
        <Input
          id="display-name"
          name="displayName"
          autocomplete="name"
          minlength={1}
          maxlength={100}
          required
          bind:value={displayName} />
      </div>
    {/if}
    <div class="space-y-2">
      <label for="email" class="text-sm font-medium">Email address</label>
      <Input
        id="email"
        name="email"
        type="email"
        autocomplete="email"
        maxlength={320}
        required
        bind:value={email} />
    </div>
    <div class="space-y-2">
      <div class="flex items-baseline justify-between gap-4">
        <label for="password" class="text-sm font-medium">Password</label>
        {#if isRegister}<span class="text-xs text-slate-500">12 characters minimum</span>{/if}
      </div>
      <Input
        id="password"
        name="password"
        type="password"
        autocomplete={isRegister ? 'new-password' : 'current-password'}
        minlength={isRegister ? 12 : undefined}
        maxlength={128}
        required
        bind:value={password} />
    </div>

    {@render problem()}

    <Button
      class="h-11 w-full bg-slate-950 text-white hover:bg-slate-800"
      type="submit"
      disabled={submitting || googleStarting}>
      {submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
    </Button>
  </form>

  <p class="mt-6 text-center text-sm text-slate-600">
    {isRegister ? 'Already have an account?' : 'New to Mermaid Workspace?'}
    <a
      class="font-semibold text-rose-600 underline-offset-4 hover:underline"
      href={`${base}/${isRegister ? 'login' : 'register'}`}
      >{isRegister ? 'Sign in' : 'Create an account'}</a>
  </p>
{/snippet}
