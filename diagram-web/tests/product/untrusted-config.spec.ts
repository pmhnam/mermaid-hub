import { expect, test, type BrowserContext } from '@playwright/test';

type ProbeWindow = Window & { __configProbe?: boolean };

const code = `flowchart LR
  A["<img src=x onerror='window.__configProbe=true'>"] --> B[Safe]`;

const configs = {
  'a loose security level': {
    dompurifyConfig: { ADD_ATTR: ['onerror'] },
    securityLevel: 'loose'
  },
  'a loosened sanitizer': {
    dompurifyConfig: { ADD_ATTR: ['onerror'] },
    flowchart: { htmlLabels: false }
  }
};

const createDiagram = async (context: BrowserContext, config: object) => {
  const registered = await context.request.post('/api/auth/register', {
    data: {
      displayName: 'Config Owner',
      email: `config-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`,
      password: 'playwright-password-123'
    }
  });
  const { accessToken } = (await registered.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${accessToken}` };
  const [workspace] = (await (
    await context.request.get('/api/workspaces', { headers })
  ).json()) as { id: string }[];
  const created = await context.request.post(`/api/workspaces/${workspace.id}/diagrams`, {
    data: { currentConfig: JSON.stringify(config), currentContent: code, title: 'Untrusted' },
    headers
  });
  const diagram = (await created.json()) as { id: string };
  const link = await context.request.put(`/api/diagrams/${diagram.id}/public-link`, {
    data: { mode: 'public_edit' },
    headers
  });
  const { shareToken } = (await link.json()) as { shareToken: string };
  return { diagramId: diagram.id, shareToken, workspaceId: workspace.id };
};

for (const [name, config] of Object.entries(configs)) {
  test(`${name} in a shared config never runs scripts`, async ({ context, page }) => {
    const { diagramId, shareToken, workspaceId } = await createDiagram(context, config);
    // The editor also leaves its diagram behind for /edit.
    const pages: [string, string][] = [
      [`/workspace/${workspaceId}`, 'img[src^="data:image/svg"]'],
      [`/workspace/${workspaceId}/diagram/${diagramId}`, '#container svg'],
      ['/edit', '#container svg'],
      [`/share#${shareToken}`, '#container svg']
    ];
    for (const [path, drawing] of pages) {
      await page.goto(path);
      await expect(page.locator(drawing).first()).toBeVisible({ timeout: 30_000 });
      // A picture that fails to load reports it a moment later.
      await page.waitForTimeout(500);
      expect(
        await page.evaluate(() => (window as ProbeWindow).__configProbe),
        path
      ).toBeUndefined();
    }
  });
}
