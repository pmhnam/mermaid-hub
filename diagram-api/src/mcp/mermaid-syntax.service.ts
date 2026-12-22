import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Worker } from 'node:worker_threads';

export type SyntaxCheck =
  | { status: 'valid' }
  | { status: 'invalid'; error: string }
  | { status: 'unchecked' };

interface PendingCheck {
  resolve: (result: SyntaxCheck) => void;
  timer: NodeJS.Timeout;
}

const CHECK_TIMEOUT_MS = 10_000;
const IDLE_TIMEOUT_MS = 60_000;

/**
 * Parses diagrams in a worker thread, so slow or hostile input can neither
 * block the API nor outlive its timeout. The worker is started on demand and
 * released when idle.
 */
@Injectable()
export class MermaidSyntaxService implements OnModuleDestroy {
  private readonly logger = new Logger(MermaidSyntaxService.name);
  private readonly pending = new Map<number, PendingCheck>();
  private worker?: Worker;
  private idleTimer?: NodeJS.Timeout;
  private nextId = 0;

  check(code: string): Promise<SyntaxCheck> {
    const worker = (this.worker ??= this.startWorker());
    clearTimeout(this.idleTimer);
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.logger.warn('Mermaid syntax check timed out');
        this.stopWorker(worker);
      }, CHECK_TIMEOUT_MS);
      this.pending.set(id, { resolve, timer });
      worker.postMessage({ id, code });
    });
  }

  onModuleDestroy(): void {
    this.stopWorker(this.worker);
  }

  private startWorker(): Worker {
    // Tests run the TypeScript sources directly; production runs the build.
    const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
    const worker = new Worker(
      new URL(`./mermaid-syntax.worker.${extension}`, import.meta.url),
      { resourceLimits: { maxOldGenerationSizeMb: 256 } },
    );
    worker.unref();
    worker.on('message', (message: { id: number; result: SyntaxCheck }) => {
      this.settle(message.id, message.result);
      if (this.pending.size === 0) {
        clearTimeout(this.idleTimer);
        this.idleTimer = setTimeout(
          () => this.stopWorker(worker),
          IDLE_TIMEOUT_MS,
        ).unref();
      }
    });
    worker.on('error', (error) => {
      this.logger.error('Mermaid syntax worker failed', error);
      this.stopWorker(worker);
    });
    return worker;
  }

  private settle(id: number, result: SyntaxCheck): void {
    const check = this.pending.get(id);
    if (!check) return;
    clearTimeout(check.timer);
    this.pending.delete(id);
    check.resolve(result);
  }

  private stopWorker(worker: Worker | undefined): void {
    if (!worker || this.worker !== worker) return;
    this.worker = undefined;
    clearTimeout(this.idleTimer);
    void worker.terminate();
    for (const id of this.pending.keys()) {
      this.settle(id, { status: 'unchecked' });
    }
  }
}
