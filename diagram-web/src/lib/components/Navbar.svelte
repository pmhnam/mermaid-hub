<script lang="ts" module>
  import { logEvent } from '$lib/util/stats';
  import { version } from 'mermaid/package.json';

  void logEvent('version', {
    mermaidVersion: version
  });
</script>

<script lang="ts">
  import MainMenu from '$/components/MainMenu.svelte';
  import { Button } from '$/components/ui/button';
  import AccountMenu from '$lib/product/AccountMenu.svelte';
  import { dismissPromotion, getActivePromotion } from '$lib/util/promos/promo.svelte';
  import { untrack, type Snippet } from 'svelte';
  import CloseIcon from '~icons/material-symbols/close-rounded';

  interface Props {
    mobileToggle?: Snippet;
    mobileActions?: Snippet;
    children: Snippet;
    hidePromotion?: boolean;
  }

  let { children, mobileActions, mobileToggle, hidePromotion = false }: Props = $props();

  let activePromotion = $state(untrack(() => (hidePromotion ? undefined : getActivePromotion())));

  const trackBannerClick = () => {
    if (!activePromotion) {
      return;
    }
    logEvent('bannerClick', {
      promotion: activePromotion.id
    });
  };
</script>

{#if activePromotion}
  <div class="top-bar z-10 flex h-fit w-full bg-primary">
    <div
      class="flex grow"
      role="button"
      tabindex="0"
      onclick={trackBannerClick}
      onkeypress={trackBannerClick}>
      <activePromotion.component {closeBanner} />
    </div>
    {#snippet closeBanner()}
      <Button
        title="Dismiss banner"
        variant="ghost"
        class="hover:bg-transparent hover:text-[#261A56]"
        size="sm"
        onclick={() => {
          dismissPromotion(activePromotion?.id);
          activePromotion = undefined;
        }}>
        <CloseIcon />
      </Button>
    {/snippet}
  </div>
{/if}

<nav class="z-50 flex p-4 sm:p-6">
  <div class="flex flex-1 items-center gap-2">
    <MainMenu />
  </div>
  <div
    id="menu"
    class="hidden flex-nowrap items-center justify-between gap-3 overflow-hidden sm:flex">
    {@render children()}
  </div>
  <div class="ml-2 flex shrink-0 items-center">
    <AccountMenu />
  </div>
  {@render mobileActions?.()}
  {@render mobileToggle?.()}
</nav>
