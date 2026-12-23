import { describe, expect, it, vi } from 'vitest';
import { env } from './env';
import { updateCode, urls } from './state.svelte';

vi.mock('./env', () => ({
  env: { krokiRendererUrl: 'https://kroki.example', rendererUrl: 'https://renderer.example' }
}));

describe('links to pictures made by a server', () => {
  it('follow the code of the diagram', async () => {
    expect(env.rendererUrl).toBe('https://renderer.example');
    const links = () => {
      const { kroki, mdCode, png, svg } = urls.current;
      return { kroki, mdCode, png, svg };
    };
    updateCode('graph TD\n  A --> B');
    await vi.waitFor(() => expect(links().mdCode).toContain('https://renderer.example/img/pako:'));
    const before = links();
    expect(before.mdCode).toBe(`[![](${before.png})](${window.location.href})`);
    expect(before.svg).toContain('https://renderer.example/svg/pako:');
    expect(before.kroki).toContain('https://kroki.example/mermaid/svg/');

    updateCode('graph TD\n  A --> Changed');
    await vi.waitFor(() => expect(links().mdCode).not.toBe(before.mdCode));
    expect(links().png).not.toBe(before.png);
    expect(links().svg).not.toBe(before.svg);
    expect(links().kroki).not.toBe(before.kroki);
  });
});
