<!--
  @component
  Exports a `waitForFontAwesomeToLoad` function that loads FontAwesome and waits for it.

  Usage:

  ```svelte
  <script lang="ts">
    import FontAwesome from '$lib/client/components/FontAwesome';
    let waitForFontAwesomeToLoad: FontAwesome["waitForFontAwesomeToLoad"];
  </script>
  <FontAwesome bind:waitForFontAwesomeToLoad />
  ```
-->
<script context="module" lang="ts">
  /**
   * Returns `true` if the code may contain FontAwesome icons, and we should
   * wait for the fonts to load before rendering.
   */
  export function mayContainFontAwesome(code: string) {
    // Icons are written as `fa:fa-car`, `::icon(fa fa-book)` or `<i class="fa-solid fa-car">`.
    // Not ideal, since we're looking at unparsed code.
    return /\bfa-[\w-]/.test(code);
  }
</script>

<script lang="ts">
  const load = async (): Promise<void> => {
    // Vite will automatically take care of adding this to our `<head>`
    await import('./FontAwesomeCSS.svelte');
    // Once the stylesheet has been parsed, the fonts will be in document.fonts
    const icons = Array.from(document.fonts).filter(({ family }) =>
      /^["']?Font ?Awesome/i.test(family)
    );
    await Promise.allSettled(icons.map((font) => font.load()));
  };
  let fontsLoaded: Promise<void> | undefined;

  /**
   * Load FontAwesome, the first time it is needed.
   *
   * @returns A promise that resolves when FontAwesome is
   * loaded, or there was an error that we ignore.
   */
  export function waitForFontAwesomeToLoad(): Promise<void> {
    fontsLoaded ??= load().catch((error: unknown) => console.error('icons failed to load', error));
    return fontsLoaded;
  }
</script>
