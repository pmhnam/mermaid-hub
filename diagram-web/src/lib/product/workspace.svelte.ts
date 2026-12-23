import { persisted } from '$/util/persist.svelte';
import { getContext, setContext } from 'svelte';
import type { Diagram, WorkspaceTree } from './types';

/** What the pages of a workspace share with the navigation around them. */
export interface WorkspaceContext {
  readonly tree: WorkspaceTree | null;
  create: (kind: 'diagram' | 'folder', folderId?: string) => void;
  /** Resolves with the id of the copy, or nothing when it could not be made. */
  duplicate: (diagram: Diagram) => Promise<string | undefined>;
  importSql: () => void;
  manage: (kind: 'diagram' | 'folder', id: string) => void;
  reload: () => Promise<void>;
  /** Resolves with what went wrong, if anything. */
  rename: (diagramId: string, title: string) => Promise<string | undefined>;
  remove: (kind: 'diagram' | 'folder', id: string) => Promise<void>;
}

const KEY = Symbol('workspace');
export const provideWorkspace = (context: WorkspaceContext): WorkspaceContext =>
  setContext(KEY, context);
export const useWorkspace = (): WorkspaceContext => getContext<WorkspaceContext>(KEY);

/** Diagrams marked as favorite in this browser. */
const favorites = persisted<string[]>('favoriteDiagrams', []);
export const isFavorite = (id: string): boolean => favorites.value.includes(id);
export const toggleFavorite = (id: string): void => {
  favorites.value = isFavorite(id)
    ? favorites.value.filter((favorite) => favorite !== id)
    : [...favorites.value, id];
};

export const dashboardView = persisted<'grid' | 'list'>('dashboardView', 'grid');
