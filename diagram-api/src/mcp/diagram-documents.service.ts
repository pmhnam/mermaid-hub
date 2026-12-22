import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { YdocManagerService } from '../collaboration/ydoc-manager/ydoc-manager.service.js';
import { DiagramsService } from '../diagrams/diagrams.service.js';
import { ResourceRole } from '../permissions/permission.types.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import {
  applyTextEdits,
  assertConfigObject,
  documentRevision,
  type TextEdit,
} from './document-edits.js';
import { MermaidSyntaxService } from './mermaid-syntax.service.js';

interface DocumentText {
  content: string;
  config: string;
}

type SyntaxOutcome = 'valid' | 'unchecked' | 'unchanged';

export interface WriteResult {
  revision: string;
  syntax: SyntaxOutcome;
}

/** Reads and writes diagram code as collaborators currently see it. */
@Injectable()
export class DiagramDocumentsService {
  constructor(
    private readonly diagrams: DiagramsService,
    private readonly documents: YdocManagerService,
    private readonly permissions: PermissionsService,
    private readonly syntax: MermaidSyntaxService,
  ) {}

  async read(diagramId: string, userId: string) {
    const diagram = await this.diagrams.findOne(diagramId, userId);
    const { content, config } =
      await this.documents.getAuthoritativeState(diagram);
    return {
      diagram,
      content,
      config,
      revision: documentRevision({ content, config }),
    };
  }

  async create(
    workspaceId: string,
    userId: string,
    input: { title: string; folderId?: string } & DocumentText,
  ) {
    assertConfigObject(input.config);
    const syntax = await this.requireValidSyntax(input.content);
    const diagram = await this.diagrams.create(workspaceId, userId, {
      title: input.title,
      folderId: input.folderId,
      currentContent: input.content,
      currentConfig: input.config,
    });
    return { diagram, revision: documentRevision(input), syntax };
  }

  async edit(
    diagramId: string,
    userId: string,
    edits: TextEdit[],
  ): Promise<WriteResult> {
    await this.requireEditor(diagramId, userId);
    const current = await this.read(diagramId, userId);
    return this.write(diagramId, userId, current, {
      content: applyTextEdits(current.content, edits),
      config: current.config,
    });
  }

  async replace(
    diagramId: string,
    userId: string,
    revision: string,
    next: Partial<DocumentText>,
  ): Promise<WriteResult> {
    if (next.content === undefined && next.config === undefined) {
      throw new BadRequestException('Provide code, config or both');
    }
    await this.requireEditor(diagramId, userId);
    const current = await this.read(diagramId, userId);
    if (current.revision !== revision) {
      throw new ConflictException(
        'The diagram changed since this revision; call get_diagram and reapply your change',
      );
    }
    if (next.config !== undefined) assertConfigObject(next.config);
    return this.write(diagramId, userId, current, {
      content: next.content ?? current.content,
      config: next.config ?? current.config,
    });
  }

  private async write(
    diagramId: string,
    userId: string,
    current: DocumentText,
    next: DocumentText,
  ): Promise<WriteResult> {
    const syntax =
      next.content === current.content
        ? 'unchanged'
        : await this.requireValidSyntax(next.content);
    await this.documents.editDocument(
      diagramId,
      userId,
      current,
      next,
      'Before MCP edit',
    );
    return { revision: documentRevision(next), syntax };
  }

  private async requireValidSyntax(
    content: string,
  ): Promise<'valid' | 'unchecked'> {
    const result = await this.syntax.check(content);
    if (result.status === 'invalid') {
      throw new BadRequestException(
        `Nothing was saved: the Mermaid code does not parse.\n${result.error}`,
      );
    }
    return result.status;
  }

  private requireEditor(diagramId: string, userId: string) {
    return this.permissions.requireDiagramRole(
      userId,
      diagramId,
      ResourceRole.Editor,
    );
  }
}
