import { Injectable } from '@nestjs/common';
import type { Diagram } from '../diagrams/entities/diagram.entity.js';

export interface DiagramVisualLayout {
  arrangement?: {
    version: 1;
    assignments: { tableId: string; service: string; database: string }[];
  };
  edgeRoutes?: Record<string, { x: number; y: number }[]>;
  engine: string;
  mode: string;
  offsets: Record<string, { x: number; y: number }>;
}

export interface DiagramDocumentState {
  content: string;
  config: string;
  visualLayout: DiagramVisualLayout | null;
}

@Injectable()
export class VersionStateProvider {
  async getAuthoritativeState(diagram: Diagram): Promise<DiagramDocumentState> {
    return {
      content: diagram.currentContent,
      config: diagram.currentConfig,
      visualLayout: diagram.visualLayout ?? null,
    };
  }

  /** The persisted Yjs state once the diagram's document becomes `state`. */
  replacePersistedState(
    _diagram: Diagram,
    _state: DiagramDocumentState,
  ): Buffer | null {
    return null;
  }

  isRoomActive(_diagramId: string): boolean {
    return false;
  }

  runExclusive<T>(_diagramId: string, operation: () => Promise<T>): Promise<T> {
    return operation();
  }

  async replaceActiveState(
    _diagramId: string,
    _state: DiagramDocumentState,
  ): Promise<void> {}

  resetCheckpointState(_diagramId: string): void {}
}
