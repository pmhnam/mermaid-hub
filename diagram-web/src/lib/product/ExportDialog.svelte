<script lang="ts">
  import * as Dialog from '$lib/components/ui/dialog';
  import {
    copyPngExport,
    downloadDiagramExport,
    exportDiagram,
    getSvgDimensions,
    serializeDiagramSvg,
    type DiagramExportBackground,
    type DiagramExportFormat
  } from '$lib/product/export';
  import CheckIcon from '~icons/material-symbols/check-rounded';
  import CopyIcon from '~icons/material-symbols/content-copy-outline-rounded';
  import PaintIcon from '~icons/material-symbols/format-color-fill-rounded';
  import LinkIcon from '~icons/material-symbols/link-rounded';
  import { exportErSql, importedSqlDialect } from '$/sql/mermaidSql';
  import type { SqlDialect } from '$/sql/types';
  import type { VisualLayout } from '$/visual/layout';
  import { picturesOf, type DiagramPictures } from '$/visual/pictures';
  import { createExportFilename } from '$/product/export';

  interface Props {
    code: string;
    config: string;
    getSvgElement?: () => SVGSVGElement | null;
    /** Opens the way to share the diagram, where there is one. */
    onshare?: () => void;
    open: boolean;
    svgElement: SVGSVGElement | null;
    title: string;
    visualLayout?: VisualLayout | null;
  }

  let {
    code,
    config,
    getSvgElement,
    onshare,
    open = $bindable(),
    svgElement,
    title,
    visualLayout
  }: Props = $props();
  const backgrounds: { label: string; value: DiagramExportBackground['type'] }[] = [
    { label: 'White', value: 'white' },
    { label: 'Black', value: 'black' },
    { label: 'Transparent', value: 'transparent' },
    { label: 'Another color', value: 'custom' }
  ];
  let format = $state<DiagramExportFormat>('png');
  const hasTables = $derived(/^\s*erDiagram\b/m.test(code));
  const formats = $derived<{ description: string; value: DiagramExportFormat }[]>([
    { description: 'High quality raster image', value: 'png' },
    { description: 'Portable document format', value: 'pdf' },
    { description: 'Scalable vector graphics', value: 'svg' },
    { description: 'Mermaid syntax code', value: 'mmd' },
    ...(hasTables ? [{ description: 'Script that creates the tables', value: 'sql' as const }] : [])
  ]);
  $effect(() => {
    if (!hasTables && format === 'sql') format = 'png';
  });
  let backgroundType = $state<DiagramExportBackground['type']>('white');
  let customColor = $state('#f4efe6');
  let scale = $state(2);
  let action = $state<'copy' | 'download' | null>(null);
  let error = $state('');
  let copied = $state(false);
  let warning = $state('');
  let pictures = $state.raw<DiagramPictures>();
  let currentSvgElement = $state<SVGSVGElement | null>(null);
  let sqlDialect = $state<SqlDialect>('postgresql');
  let sqlPreview = $state('');
  let sqlWarnings = $state<string[]>([]);
  let sqlError = $state('');
  let rememberedCode = '';
  $effect(() => {
    if (!open || code === rememberedCode) return;
    rememberedCode = code;
    try {
      sqlDialect = importedSqlDialect(code) ?? 'postgresql';
    } catch {
      /* Show the error when SQL export is selected. */
    }
  });
  $effect(() => {
    if (!open || format !== 'sql') return;
    copied = false;
    sqlError = '';
    sqlPreview = '';
    sqlWarnings = [];
    try {
      const result = exportErSql(code, sqlDialect);
      sqlPreview = result.sql;
      sqlWarnings = result.warnings;
    } catch (caught) {
      sqlError = caught instanceof Error ? caught.message : 'Unable to export SQL.';
    }
  });

  const background = $derived<DiagramExportBackground>(
    backgroundType === 'custom' ? { color: customColor, type: 'custom' } : { type: backgroundType }
  );
  const effectiveBackground = $derived<DiagramExportBackground>(
    format === 'pdf' ? { type: 'white' } : background
  );
  const pixels = $derived.by(() => {
    if (!currentSvgElement) return '';
    try {
      const { height, width } = getSvgDimensions(currentSvgElement);
      return `${Math.round(width * scale)} × ${Math.round(height * scale)} px`;
    } catch {
      return '';
    }
  });
  const previewSource = $derived(
    currentSvgElement
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
          serializeDiagramSvg(currentSvgElement, effectiveBackground, false, pictures)
        )}`
      : ''
  );

  $effect(() => {
    if (!open) return;
    const refreshSvg = () => {
      const latest = getSvgElement?.() ?? svgElement;
      if (latest !== currentSvgElement) currentSvgElement = latest;
    };
    refreshSvg();
    const timer = setInterval(refreshSvg, 250);
    return () => clearInterval(timer);
  });

  $effect(() => {
    const svg = currentSvgElement;
    pictures = undefined;
    if (!svg) return;
    let current = true;
    void picturesOf(svg).then((found) => {
      if (current) pictures = found;
    });
    return () => {
      current = false;
    };
  });

  const createExport = async (requestedFormat: DiagramExportFormat) => {
    const latestSvgElement = getSvgElement?.() ?? currentSvgElement ?? svgElement;
    if (!latestSvgElement && requestedFormat !== 'mmd') {
      throw new Error('The diagram preview is not ready to export.');
    }
    currentSvgElement = latestSvgElement;
    const result = await exportDiagram({
      background,
      code,
      config,
      format: requestedFormat,
      scale: requestedFormat === 'png' ? scale : undefined,
      svgElement: latestSvgElement as SVGSVGElement,
      title,
      visualLayout
    });
    warning = result.warning ?? '';
    return result;
  };

  const download = async (): Promise<void> => {
    error = '';
    warning = '';
    action = 'download';
    try {
      if (format === 'sql') {
        const result = exportErSql(code, sqlDialect);
        downloadDiagramExport({
          blob: new Blob([result.sql], { type: 'application/sql' }),
          filename: createExportFilename(title, 'sql')
        });
      } else downloadDiagramExport(await createExport(format));
    } catch (caught) {
      error = caught instanceof Error ? caught.message : 'The diagram could not be exported.';
    } finally {
      action = null;
    }
  };

  const copyPng = async (): Promise<void> => {
    error = '';
    warning = '';
    copied = false;
    action = 'copy';
    try {
      await copyPngExport(createExport('png'));
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch (caught) {
      error = caught instanceof Error ? caught.message : 'The PNG could not be copied.';
    } finally {
      action = null;
    }
  };

  const copySql = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(sqlPreview);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch {
      error = 'Unable to copy. Select the SQL preview and copy it manually.';
    }
  };

  const handleOpenChange = (nextOpen: boolean): void => {
    if (!nextOpen) {
      error = '';
      warning = '';
      copied = false;
      currentSvgElement = null;
    }
  };
</script>

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="canvas-dialog max-h-[94vh] gap-6 overflow-y-auto sm:max-w-[calc(100vw-3rem)] lg:max-w-[62.5rem]">
    <Dialog.Header>
      <Dialog.Title class="text-xl font-bold">Export diagram</Dialog.Title>
    </Dialog.Header>

    <div class="grid gap-6 md:grid-cols-[17rem_minmax(0,1fr)]">
      <div class="space-y-6">
        <fieldset>
          <legend class="mb-3 font-semibold">Export format</legend>
          <div class="grid gap-2">
            {#each formats as { description, value } (value)}
              <label class="format">
                <input type="radio" name="export-format" bind:group={format} {value} />
                <span
                  ><span class="block leading-5 font-semibold">{value.toUpperCase()}</span><span
                    class="block text-sm text-[var(--canvas-soft-ink)]">{description}</span
                  ></span>
              </label>
            {/each}
          </div>
        </fieldset>

        {#if format === 'sql'}
          <label class="block font-semibold"
            >Target database<select
              aria-label="Target database"
              class="mt-3 h-10 w-full rounded-lg border-2 border-[var(--canvas-menu-line)] bg-background px-2 text-sm font-normal"
              bind:value={sqlDialect}
              ><option value="postgresql">PostgreSQL</option><option value="mysql"
                >MySQL / MariaDB</option
              ></select
            ></label>
        {:else}
          <fieldset disabled={format === 'mmd' || format === 'pdf'} class="disabled:opacity-50">
            <legend class="mb-3 font-semibold">Background color</legend>
            <div class="flex items-center gap-2">
              {#each backgrounds as { label, value } (value)}
                <label class={['background', value]} title={label}>
                  <input
                    class="sr-only"
                    type="radio"
                    name="export-background"
                    aria-label={label}
                    bind:group={backgroundType}
                    {value} />
                  {#if value === 'custom'}
                    <PaintIcon class="size-5" />
                    <input
                      class="absolute inset-0 size-full cursor-pointer opacity-0"
                      type="color"
                      aria-label="Custom color"
                      disabled={format === 'mmd' || format === 'pdf'}
                      bind:value={customColor}
                      onclick={() => (backgroundType = 'custom')} />
                  {/if}
                </label>
              {/each}
            </div>
            {#if format === 'pdf'}
              <p class="mt-2 text-xs text-[var(--canvas-soft-ink)]">
                PDF exports always use a white background.
              </p>
            {/if}
          </fieldset>
          {#if format === 'png'}
            <fieldset>
              <legend class="mb-3 font-semibold">Size</legend>
              <div class="flex items-center gap-1">
                {#each [1, 2, 3, 4] as value (value)}
                  <label
                    class="cursor-pointer rounded-lg px-2.5 py-1.5 text-sm font-medium hover:bg-[var(--canvas-bar-hover)] has-checked:bg-[var(--canvas-pill)] has-focus-visible:outline-2">
                    <input
                      class="sr-only"
                      type="radio"
                      name="export-size"
                      bind:group={scale}
                      {value} />
                    {value}x
                  </label>
                {/each}
                <span class="ml-auto text-xs text-[var(--canvas-soft-ink)]">{pixels}</span>
              </div>
            </fieldset>
          {/if}
        {/if}
      </div>

      <section class="flex min-w-0 flex-col" aria-labelledby="export-preview-heading">
        <h2 id="export-preview-heading" class="mb-3 font-semibold">Preview</h2>
        {#if format === 'sql'}
          {#if sqlError}<p role="alert" class="text-sm text-destructive">{sqlError}</p>{/if}
          {#if sqlPreview}
            <div class="relative flex min-h-80 flex-1">
              <textarea
                aria-label="SQL preview"
                class="thin-scroll w-full resize-none rounded-xl border-2 border-[var(--canvas-menu-line)] bg-background p-4 pr-14 font-mono text-xs"
                readonly
                value={sqlPreview}></textarea>
              <button
                class="copy"
                disabled={Boolean(sqlError)}
                title={copied ? 'Copied SQL' : 'Copy SQL'}
                aria-label={copied ? 'Copied SQL' : 'Copy SQL'}
                onclick={copySql}
                >{#if copied}<CheckIcon class="size-5" />{:else}<CopyIcon
                    class="size-5" />{/if}</button>
            </div>
          {/if}
          <p class="mt-2 text-xs text-[var(--canvas-soft-ink)]">
            Tables, constraints and indexes as they are now, not an incremental migration.
          </p>
          {#if sqlWarnings.length}<details open class="mt-2">
              <summary class="text-sm font-medium">Conversion notes ({sqlWarnings.length})</summary>
              <ul
                class="thin-scroll mt-2 max-h-28 list-inside list-disc space-y-1 overflow-auto text-xs text-[var(--canvas-soft-ink)]">
                {#each sqlWarnings as warning (warning)}<li>{warning}</li>{/each}
              </ul>
            </details>{/if}
        {:else}
          <div
            class={[
              'preview relative grid min-h-64 flex-1 place-items-center overflow-hidden rounded-xl border-2 border-[var(--canvas-menu-line)] p-3 md:min-h-[25rem]',
              effectiveBackground.type
            ]}
            style:--custom={customColor}>
            {#if previewSource}
              <img
                class="absolute inset-3 size-[calc(100%-1.5rem)] object-contain"
                src={previewSource}
                alt={`Export preview of ${title}`} />
            {:else}
              <p class="px-4 text-center text-sm text-muted-foreground">
                Diagram preview unavailable
              </p>
            {/if}
            {#if format === 'png'}
              <button
                class="copy"
                title={copied ? 'Copied PNG' : 'Copy PNG'}
                aria-label={copied ? 'Copied PNG' : 'Copy PNG'}
                disabled={action !== null || !currentSvgElement}
                onclick={copyPng}
                >{#if copied}<CheckIcon class="size-5" />{:else}<CopyIcon
                    class="size-5" />{/if}</button>
            {/if}
          </div>
        {/if}
      </section>
    </div>

    {#if error}
      <p class="text-sm text-destructive" role="alert">{error}</p>
    {:else if warning}
      <p class="text-sm text-amber-700 dark:text-amber-400" role="status">{warning}</p>
    {/if}

    <div class="flex flex-wrap items-center gap-3">
      {#if onshare}
        <p
          class="flex min-h-12 items-center gap-2.5 rounded-lg bg-[var(--canvas-menu)] px-3 text-sm">
          <LinkIcon class="size-5 shrink-0" />
          <span
            ><button
              class="underline underline-offset-2"
              onclick={() => {
                open = false;
                onshare();
              }}>Share your diagram</button> directly instead. No account required for viewers.</span>
        </p>
      {/if}
      <div class="ml-auto flex gap-3">
        <Dialog.Close class="canvas-action soft" disabled={action !== null}>Cancel</Dialog.Close>
        <button
          class="canvas-action"
          onclick={download}
          disabled={action !== null ||
            (format === 'sql'
              ? !sqlPreview || Boolean(sqlError)
              : !currentSvgElement && format !== 'mmd')}
          >{action === 'download' ? 'Exporting…' : 'Export'}</button>
      </div>
    </div>
  </Dialog.Content>
</Dialog.Root>

<style>
  .format {
    display: flex;
    cursor: pointer;
    align-items: flex-start;
    gap: 0.75rem;
    border: 2px solid var(--canvas-menu-line);
    border-radius: 0.5rem;
    padding: 0.75rem;
  }
  .format:hover {
    background: var(--canvas-menu);
  }
  .format:has(:checked) {
    border-color: var(--canvas-pill-active);
    background: var(--canvas-pill);
  }
  .format:has(:focus-visible),
  .background:has(:focus-visible) {
    outline: 2px solid var(--canvas-select);
    outline-offset: 1px;
  }
  .format input {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
    margin-top: 0.125rem;
    accent-color: var(--canvas-teal);
  }
  .background {
    position: relative;
    display: grid;
    width: 2rem;
    height: 2rem;
    cursor: pointer;
    place-items: center;
    border: 1px solid var(--canvas-menu-edge);
    border-radius: 0.5rem;
  }
  .background:has(:checked) {
    outline: 2px solid var(--canvas-teal);
    outline-offset: 1px;
  }
  .white {
    background: white;
  }
  .black {
    background: black;
  }
  .transparent {
    background: repeating-conic-gradient(#e3e6ea 0 25%, white 0 50%) 0 0 / 1rem 1rem;
  }
  .preview.custom {
    background: var(--custom);
  }
  .copy {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
    display: grid;
    width: 2.25rem;
    height: 2.25rem;
    place-items: center;
    border-radius: 0.5rem;
    background: var(--canvas-menu);
    color: var(--canvas-ink);
  }
  .copy:hover:not(:disabled) {
    background: var(--canvas-pill);
  }
  .copy:disabled {
    opacity: 0.5;
  }
</style>
