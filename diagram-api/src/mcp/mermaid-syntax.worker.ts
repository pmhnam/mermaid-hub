import { parentPort } from 'node:worker_threads';
import { JSDOM } from 'jsdom';
import type { SyntaxCheck } from './mermaid-syntax.service.js';

// Mermaid sanitizes labels through DOMPurify, which needs a DOM even when only
// parsing. The globals stay inside this worker.
const { window } = new JSDOM('');
Object.assign(globalThis, { window, document: window.document });
const { default: mermaid } = await import('mermaid');

async function check(code: string): Promise<SyntaxCheck> {
  try {
    await mermaid.parse(code);
    return { status: 'valid' };
  } catch (error) {
    if (!(error instanceof Error)) {
      return { status: 'invalid', error: String(error) };
    }
    // The web app renders ZenUML through a plugin Mermaid core does not know.
    if (error.name === 'UnknownDiagramError' && /^[ \t]*zenuml\b/m.test(code)) {
      return { status: 'unchecked' };
    }
    return { status: 'invalid', error: error.message };
  }
}

parentPort!.on('message', ({ id, code }: { id: number; code: string }) => {
  void check(code).then((result) => parentPort!.postMessage({ id, result }));
});
