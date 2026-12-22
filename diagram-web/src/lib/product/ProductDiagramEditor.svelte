<script lang="ts">
  import { goto } from '$app/navigation';
  import { base } from '$app/paths';
  import Editor from '$lib/components/Editor.svelte';
  import CodeToggle from '$lib/components/canvas/CodeToggle.svelte';
  import View from '$lib/components/View.svelte';
  import { Button } from '$lib/components/ui/button';
  import * as Resizable from '$lib/components/ui/resizable';
  import { defaultState } from '$lib/constants';
  import { ApiError } from '$lib/product/api';
  import { auth } from '$lib/product/auth.svelte';
  import { CollaborativeDocumentController } from '$lib/product/collaboration/CollaborativeDocumentController';
  import PreviewCursors from '$lib/product/collaboration/PreviewCursors.svelte';
  import {
    presenceInitials,
    presenceRevision,
    type RemotePreviewCursor
  } from '$lib/product/collaboration/presence';
  import ExportDialog from '$lib/product/ExportDialog.svelte';
  import ShareDialog from '$lib/product/ShareDialog.svelte';
  import AppearanceToggle from '$lib/components/AppearanceToggle.svelte';
  import VersionPanel from '$lib/product/VersionPanel.svelte';
  import CommentsPanel from '$lib/product/CommentsPanel.svelte';
  import { isFavorite, toggleFavorite, useWorkspace } from '$lib/product/workspace.svelte';
  import type { Diagram, DiagramVersion, ResourceRole } from '$lib/product/types';
  import type { SourceRange, SourceSelectionRequest } from '$lib/types';
  import { createVersionDiff } from '$lib/product/version-diff';
  import { editorPanelOpen } from '$lib/util/editorPanel.svelte';
  import { PanZoomState } from '$lib/util/panZoom';
  import { nodeText } from '$lib/visual/canvasGraph';
  import {
    updateMermaidDocumentLayout,
    type LayoutEngine,
    type VisualLayout
  } from '$lib/visual/layout';
  import {
    disableURLSubscription,
    replaceInputState,
    updateCodeStore,
    validatedState
  } from '$lib/util/state.svelte';
  import { onMount, tick, untrack } from 'svelte';
  import CodeIcon from '~icons/custom/code';
  import DownloadIcon from '~icons/material-symbols/download';
  import HistoryIcon from '~icons/material-symbols/history-rounded';
  import SettingsIcon from '~icons/material-symbols/settings-outline-rounded';
  import ShareIcon from '~icons/material-symbols/share';
  import FavoriteIcon from '~icons/material-symbols/favorite-outline-rounded';
  import FavoriteFilledIcon from '~icons/material-symbols/favorite-rounded';
  import CommentIcon from '~icons/material-symbols/chat-bubble-outline-rounded';

  const { diagramId, workspaceId }: { diagramId: string; workspaceId: string } = $props();
  const workspace = useWorkspace();
  const panZoomState = new PanZoomState();
  let renaming = $state(false);
  let renameError = $state('');
  const folder = $derived(
    workspace.tree?.folders.find((candidate) => candidate.id === diagram?.folderId)
  );
  const rename = async (next: string): Promise<void> => {
    if (!renaming) return;
    renaming = false;
    const previous = title;
    if (!next.trim() || next.trim() === previous) return;
    title = next.trim();
    renameError = (await workspace.rename(diagramId, title)) ?? '';
    if (renameError) title = previous;
  };
  let title = $state('Loading diagram...');
  let diagram = $state<Diagram | null>(null);
  let loaded = $state(false);
  let error = $state('');
  let collaborationError = $state('');
  let collaborationStatus = $state('connecting');
  let role = $state<ResourceRole>('viewer');
  let controller = $state<CollaborativeDocumentController | null>(null);
  let presence = $state<{ color: string; displayName: string; userId: string }[]>([]);
  let previewCursors = $state<RemotePreviewCursor[]>([]);
  let mobilePanel = $state<'editor' | 'preview'>('editor');
  let viewportWidth = $state(0);
  let isMobile = $derived(viewportWidth < 768);
  let historyOpen = $state(false);
  let shareOpen = $state(false);
  let commentsOpen = $state(false);
  let commentTarget = $state<string>();
  let exportOpen = $state(false);
  let codePane: Resizable.Pane | undefined = $state();
  let editorSize = 36;
  $effect(() => {
    const pane = codePane;
    const mobile = isMobile;
    const panel = mobilePanel;
    const open = editorPanelOpen.value;
    if (!pane) return;
    // Pane.resize reads its internal reactive layout. Tracking those reads would
    // run this effect on every drag and immediately restore the previous size.
    untrack(() => pane.resize(mobile ? (panel === 'editor' ? 100 : 0) : open ? editorSize : 0));
  });
  let previewElement = $state<HTMLElement | null>(null);
  let exportSvgElement = $state<SVGSVGElement | null>(null);
  let versions = $state<DiagramVersion[]>([]);
  let selectedVersion = $state<DiagramVersion | null>(null);
  let versionsLoading = $state(false);
  let versionMessage = $state('');
  let actionMessage = $state('');
  let currentContent = $state('');
  let currentConfig = $state('');
  let currentVisualLayout = $state<VisualLayout | undefined>();
  let selectionRequest = $state<SourceSelectionRequest | undefined>();
  let selectionId = 0;
  let previewRevision = $derived(presenceRevision(currentContent, currentConfig));
  let routeDestroyed = false;
  let versionDiff = $derived(
    selectedVersion
      ? createVersionDiff(
          { config: currentConfig, content: currentContent },
          { config: selectedVersion.config, content: selectedVersion.content }
        )
      : null
  );
  let cleanup = (): void => undefined;

  const loadVersions = async (): Promise<void> => {
    versionsLoading = true;
    try {
      versions = await auth.api.getVersions(diagramId);
    } catch (caught) {
      actionMessage = caught instanceof ApiError ? caught.message : 'Unable to load versions.';
    } finally {
      versionsLoading = false;
    }
  };

  const selectVersion = async (version: DiagramVersion): Promise<void> => {
    try {
      selectedVersion = await auth.api.getVersion(diagramId, version.id);
    } catch (caught) {
      actionMessage = caught instanceof ApiError ? caught.message : 'Unable to load this version.';
    }
  };

  const createVersion = async (): Promise<void> => {
    actionMessage = '';
    try {
      await auth.api.createVersion(diagramId, versionMessage);
      versionMessage = '';
      actionMessage = 'Version saved.';
      await loadVersions();
    } catch (caught) {
      actionMessage = caught instanceof ApiError ? caught.message : 'Unable to save a version.';
    }
  };

  const restoreVersion = async (): Promise<void> => {
    if (
      !selectedVersion ||
      !confirm(
        `Restore version ${selectedVersion.versionNumber}? A checkpoint will be created first.`
      )
    ) {
      return;
    }
    actionMessage = '';
    try {
      await auth.api.restoreVersion(diagramId, selectedVersion.id);
      historyOpen = false;
      actionMessage =
        'Restore requested. The collaborative document will update when synchronized.';
      await loadVersions();
    } catch (caught) {
      actionMessage =
        caught instanceof ApiError ? caught.message : 'Unable to restore this version.';
    }
  };

  const openExport = async (): Promise<void> => {
    if (isMobile && mobilePanel !== 'preview') {
      mobilePanel = 'preview';
      await tick();
    }
    exportSvgElement = previewElement?.querySelector('#container svg') ?? null;
    exportOpen = true;
  };

  const enterFullscreen = async (): Promise<void> => {
    await previewElement?.requestFullscreen();
  };

  const selectSource = (range: SourceRange): void => {
    editorPanelOpen.value = true;
    mobilePanel = 'editor';
    updateCodeStore({ editorMode: 'code' });
    selectionRequest = { ...range, id: ++selectionId };
  };

  const updateCollaborativeLayout = (engine: LayoutEngine): void => {
    if (!controller || role === 'viewer') return;
    const document = updateMermaidDocumentLayout(
      controller.code.toString(),
      controller.config.toString(),
      engine
    );
    if (document) {
      controller.setDocumentAndVisualLayout(document.code, document.config, undefined);
    }
  };

  const updateVisualLayout = (layout: VisualLayout): void => {
    if (controller && role !== 'viewer') controller.setVisualLayout(layout);
  };

  const initialize = async (): Promise<void> => {
    disableURLSubscription();
    if (window.location.hash) {
      history.replaceState(undefined, '', window.location.pathname + window.location.search);
    }
    await auth.initialize();
    if (routeDestroyed) return;
    if (auth.current.status !== 'authenticated' || !auth.current.user) {
      await goto(`${base}/login?redirect=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    try {
      const loadedDiagram = await auth.api.getDiagram(diagramId);
      if (routeDestroyed) return;
      if (loadedDiagram.workspaceId !== workspaceId) {
        error = 'This diagram does not belong to the selected workspace.';
        return;
      }
      diagram = loadedDiagram;
      title = loadedDiagram.title;
      const collaboration = new CollaborativeDocumentController({
        apiBaseUrl: import.meta.env.MERMAID_API_URL ?? '',
        browserOrigin: window.location.origin,
        diagramId,
        getTicket: () => auth.api.createCollaborationTicket(diagramId),
        user: auth.current.user
      });
      controller = collaboration;

      const syncDocument = (): void => {
        currentContent = collaboration.code.toString();
        currentConfig = collaboration.config.toString();
        currentVisualLayout = collaboration.getVisualLayout();
        if (loaded) {
          updateCodeStore({
            code: currentContent,
            mermaid: currentConfig,
            visualLayout: currentVisualLayout
          });
        }
      };
      collaboration.code.observe(syncDocument);
      collaboration.config.observe(syncDocument);
      collaboration.layout.observe(syncDocument);
      const unsubscribe = collaboration.subscribe(() => {
        collaborationStatus = collaboration.status;
        collaborationError = collaboration.error;
        presence = collaboration.presence;
        previewCursors = collaboration.previewCursors;
        role = collaboration.role;
        if (collaboration.synced && !loaded) {
          syncDocument();
          replaceInputState({
            ...defaultState,
            code: currentContent,
            editorMode: 'code',
            mermaid: currentConfig,
            visualLayout: currentVisualLayout
          });
          loaded = true;
          void loadVersions();
        }
      });
      cleanup = () => {
        unsubscribe();
        collaboration.code.unobserve(syncDocument);
        collaboration.config.unobserve(syncDocument);
        collaboration.layout.unobserve(syncDocument);
        collaboration.destroy();
      };
      await collaboration.start();
    } catch (caught) {
      error = caught instanceof ApiError ? caught.message : 'Unable to load this diagram.';
    }
  };

  const handleDiagramUpdated = (event: Event): void => {
    const updated = (event as CustomEvent<Diagram>).detail;
    if (updated.id !== diagramId) return;
    diagram = updated;
    title = updated.title;
  };

  onMount(() => {
    window.addEventListener('product-diagram-updated', handleDiagramUpdated);
    void initialize();
    return () => {
      routeDestroyed = true;
      window.removeEventListener('product-diagram-updated', handleDiagramUpdated);
      cleanup();
    };
  });
</script>

<svelte:window bind:innerWidth={viewportWidth} />

<div class="flex h-full min-h-0 flex-col bg-background text-foreground">
  <header
    class="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-card px-3 py-2 text-card-foreground md:px-4">
    <div class="flex min-w-0 flex-1 basis-full items-center gap-1 sm:basis-0">
      <div class="min-w-0">
        <div class="flex min-w-0 items-center gap-1 text-sm md:text-base">
          <a
            class="hidden shrink-0 text-muted-foreground hover:text-foreground lg:inline"
            href={`${base}/workspace/${workspaceId}${folder ? `?folder=${folder.id}` : ''}`}
            >{folder?.name ?? 'All diagrams'}</a>
          <span class="hidden text-muted-foreground lg:inline" aria-hidden="true">/</span>
          {#if renaming}
            <!-- svelte-ignore a11y_autofocus -->
            <input
              class="h-7 w-64 max-w-full min-w-0 rounded-md border border-[var(--canvas-select)] bg-background px-1.5 font-semibold outline-none"
              aria-label="Diagram name"
              maxlength="160"
              autofocus
              value={title}
              onfocus={(event) => event.currentTarget.select()}
              onblur={(event) => rename(event.currentTarget.value)}
              onkeydown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') renaming = false;
              }} />
          {:else}
            <h1 class="min-w-0 truncate font-semibold">
              {#if diagram && role !== 'viewer'}
                <button
                  class="max-w-full truncate rounded-md px-1.5 py-0.5 hover:bg-muted"
                  title="Rename"
                  onclick={() => (renaming = true)}>{title}</button>
              {:else}<span class="px-1.5">{title}</span>{/if}
            </h1>
          {/if}
        </div>
        <p class="px-1.5 text-[11px] text-muted-foreground lg:px-0" aria-live="polite">
          {collaborationStatus === 'synced'
            ? role === 'viewer'
              ? 'Live, view only'
              : 'Live and synchronized'
            : collaborationStatus === 'connecting'
              ? 'Connecting...'
              : 'Reconnecting...'}
        </p>
      </div>
      {#if diagram}
        {@const marked = isFavorite(diagram.id)}
        <Button
          size="icon"
          variant="ghost"
          class={['hidden size-8 shrink-0 self-start sm:inline-flex', marked && 'text-rose-600']}
          aria-pressed={marked}
          aria-label={marked ? 'Remove from favorites' : 'Add to favorites'}
          title={marked ? 'Remove from favorites' : 'Add to favorites'}
          onclick={() => toggleFavorite(diagramId)}
          >{#if marked}<FavoriteFilledIcon />{:else}<FavoriteIcon />{/if}</Button>
      {/if}
    </div>
    <div class="flex items-center gap-1 sm:gap-2">
      <div class="hidden -space-x-2 sm:flex" aria-label="People viewing this diagram">
        {#each presence.slice(0, 5) as user (user.userId)}
          <span
            data-testid="presence-user"
            class="grid size-8 place-items-center rounded-full border-2 border-card text-[10px] font-bold text-white"
            style={`background-color: ${user.color}`}
            title={user.displayName}>{presenceInitials(user.displayName)}</span>
        {/each}
      </div>
      <!-- On phones this is in the navigation. -->
      <div class="hidden sm:block"><AppearanceToggle compact /></div>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Comments"
        aria-pressed={commentsOpen}
        class={commentsOpen ? 'bg-[var(--canvas-bar-active)]' : undefined}
        onclick={() => {
          commentTarget = undefined;
          commentsOpen = !commentsOpen;
        }}><CommentIcon /><span class="hidden xl:inline">Comments</span></Button>
      <Button
        size="sm"
        variant="ghost"
        aria-pressed={historyOpen}
        aria-label="Versions"
        onclick={() => {
          historyOpen = !historyOpen;
          // Collaborators and MCP clients add versions while this page is open.
          if (historyOpen) void loadVersions();
        }}>
        <HistoryIcon /> <span class="hidden xl:inline">Versions</span>
      </Button>
      <Button
        class="border border-[var(--canvas-bar-border)] bg-[var(--canvas-bar)] text-[var(--canvas-ink)] hover:bg-[var(--canvas-bar-hover)]"
        size="sm"
        variant="ghost"
        onclick={openExport}>
        <span class="sr-only sm:hidden">Export</span>
        <DownloadIcon /> <span class="hidden sm:inline">Export</span>
      </Button>
      {#if role === 'owner'}
        <Button
          class="bg-foreground text-background hover:bg-foreground/85"
          size="sm"
          onclick={() => (shareOpen = true)}>
          <span class="sr-only sm:hidden">Share</span>
          <ShareIcon /> <span class="hidden sm:inline">Share</span>
        </Button>
      {/if}
      <div class="flex items-center gap-1 rounded-lg bg-muted p-1 md:hidden">
        <Button
          size="sm"
          variant={mobilePanel === 'editor' ? 'secondary' : 'ghost'}
          aria-pressed={mobilePanel === 'editor'}
          onclick={() => (mobilePanel = 'editor')}>Edit</Button>
        <Button
          size="sm"
          variant={mobilePanel === 'preview' ? 'secondary' : 'ghost'}
          aria-pressed={mobilePanel === 'preview'}
          onclick={() => (mobilePanel = 'preview')}>Preview</Button>
      </div>
    </div>
  </header>

  {#if error || collaborationError || renameError}
    <div
      class="border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive"
      role="alert">
      {error || collaborationError || renameError}
    </div>
  {/if}

  <VersionPanel
    bind:open={historyOpen}
    {versions}
    selected={selectedVersion}
    loading={versionsLoading}
    bind:message={versionMessage}
    feedback={actionMessage}
    canSave={role !== 'viewer'}
    canRestore={role === 'owner'}
    diff={versionDiff}
    onSelect={selectVersion}
    onSave={createVersion}
    onRestore={restoreVersion} />

  {#snippet editorPanel()}
    <section
      data-testid="product-editor"
      class="flex h-full min-h-0 flex-col bg-background"
      aria-label="Diagram editor">
      <div class="flex h-11 shrink-0 items-center gap-1 border-b bg-muted px-3">
        <Button
          size="sm"
          variant={validatedState.current.editorMode === 'code' ? 'secondary' : 'ghost'}
          aria-pressed={validatedState.current.editorMode === 'code'}
          onclick={() => updateCodeStore({ editorMode: 'code' })}><CodeIcon /> Code</Button>
        <Button
          size="sm"
          variant={validatedState.current.editorMode === 'config' ? 'secondary' : 'ghost'}
          aria-pressed={validatedState.current.editorMode === 'config'}
          onclick={() => updateCodeStore({ editorMode: 'config' })}><SettingsIcon /> Config</Button>
      </div>
      <div class="min-h-0 flex-1">
        {#if controller}
          <Editor
            {isMobile}
            {selectionRequest}
            collaboration={{
              awareness: controller.awareness,
              code: controller.code,
              config: controller.config,
              readOnly: role === 'viewer'
            }} />
        {/if}
      </div>
    </section>
  {/snippet}

  {#snippet codeToggle()}
    <CodeToggle type={validatedState.current.diagramType} />
  {/snippet}

  {#snippet previewPanel()}
    <section
      bind:this={previewElement}
      class="relative h-full min-h-0 overflow-hidden bg-background"
      aria-label="Diagram preview">
      <View
        onComment={(target) => {
          commentTarget = target;
          commentsOpen = true;
        }}
        onSourceSelect={selectSource}
        onDocumentChange={(before, after) => {
          if (
            !controller ||
            role === 'viewer' ||
            controller.code.toString() !== before.code ||
            controller.config.toString() !== before.config
          )
            return false;
          if (after.resetView) updateCodeStore({ pan: undefined, zoom: undefined });
          controller.setDocumentAndVisualLayout(
            after.code,
            after.config,
            after.visualLayout ?? controller.getVisualLayout()
          );
          return true;
        }}
        {panZoomState}
        shouldShowGrid={validatedState.current.grid}
        editable={role !== 'viewer'}
        onVisualLayoutChange={updateVisualLayout}
        visualLayout={validatedState.current.visualLayout}
        controls
        onFullScreen={enterFullscreen}
        onLayoutChange={updateCollaborativeLayout}
        toolbarStart={isMobile ? undefined : codeToggle} />
      {#if controller}
        <PreviewCursors
          container={previewElement}
          {controller}
          cursors={previewCursors}
          revision={previewRevision} />
      {/if}
    </section>
  {/snippet}

  {#if !loaded && !error}
    <div class="grid min-h-0 flex-1 place-items-center" role="status">
      <div class="text-center">
        <div
          class="mx-auto size-7 animate-spin rounded-full border-2 border-slate-300 border-t-rose-500">
        </div>
        <p class="mt-3 text-sm text-slate-500">Joining collaborative document...</p>
      </div>
    </div>
  {:else if loaded && controller}
    <div class="relative flex min-h-0 flex-1">
      <Resizable.PaneGroup direction="horizontal" autoSaveId="productEditor">
        <Resizable.Pane
          bind:this={codePane}
          defaultSize={36}
          onResize={(size) => {
            if (!isMobile && size > 0) editorSize = size;
          }}
          minSize={isMobile ? 0 : 22}
          collapsible
          collapsedSize={0}>{@render editorPanel()}</Resizable.Pane>
        <Resizable.Handle
          withHandle
          aria-label="Resize code editor"
          class={isMobile || !editorPanelOpen.value ? 'hidden' : 'cursor-col-resize after:w-3'} />
        <Resizable.Pane minSize={isMobile ? 0 : 35}>{@render previewPanel()}</Resizable.Pane>
      </Resizable.PaneGroup>
      <CommentsPanel
        labelOf={(id) =>
          nodeText(
            previewElement?.querySelector(`#container [data-canvas-id="${CSS.escape(id)}"]`)
          ) ?? id}
        {diagramId}
        bind:open={commentsOpen}
        bind:target={commentTarget}
        owner={role === 'owner'} />
    </div>
  {/if}
</div>

{#if diagram && role === 'owner'}
  <ShareDialog {diagram} bind:open={shareOpen} />
{/if}
<ExportDialog
  code={currentContent}
  config={currentConfig}
  getSvgElement={() => previewElement?.querySelector('#container svg') ?? null}
  bind:open={exportOpen}
  svgElement={exportSvgElement}
  {title}
  visualLayout={currentVisualLayout} />
