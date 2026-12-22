import { All, Controller, Req, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { AccessTokenGuard, type McpRequest } from './access-token.guard.js';
import { McpService } from './mcp.service.js';

@ApiExcludeController()
@UseGuards(AccessTokenGuard)
@Controller('mcp')
export class McpController {
  constructor(private readonly mcp: McpService) {}

  // The transport answers the methods it does not support with 405 itself.
  @All()
  handle(@Req() request: McpRequest, @Res() response: Response) {
    return this.mcp.handle(request, response, request.body);
  }
}
