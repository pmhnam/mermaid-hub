import { Module } from '@nestjs/common';
import { AccessTokensModule } from '../access-tokens/access-tokens.module.js';
import { CollaborationModule } from '../collaboration/collaboration.module.js';
import { DiagramsModule } from '../diagrams/diagrams.module.js';
import { FoldersModule } from '../folders/folders.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { VersionsModule } from '../versions/versions.module.js';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { DiagramDocumentsService } from './diagram-documents.service.js';
import { McpController } from './mcp.controller.js';
import { McpService } from './mcp.service.js';
import { MermaidSyntaxService } from './mermaid-syntax.service.js';

@Module({
  imports: [
    AccessTokensModule,
    CollaborationModule,
    DiagramsModule,
    FoldersModule,
    PermissionsModule,
    VersionsModule,
    WorkspacesModule,
  ],
  controllers: [McpController],
  providers: [DiagramDocumentsService, McpService, MermaidSyntaxService],
})
export class McpModule {}
