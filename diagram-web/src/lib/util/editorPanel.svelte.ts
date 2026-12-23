import { persisted } from './persist.svelte';

/** Whether the code is shown next to the canvas. Remembered, as most people prefer one way. */
export const editorPanelOpen = persisted('editorPanelOpen', true);

/** Whether the snippets below the code are unfolded. */
export const snippetsOpen = persisted('snippetsOpen', false);
