/** Name people use for a Mermaid theme, such as `Redux Color` for `redux-color`. */
export const themeName = (theme: string): string =>
  theme
    .split('-')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
