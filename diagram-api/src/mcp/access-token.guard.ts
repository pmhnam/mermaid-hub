import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthInfo } from '@modelcontextprotocol/server';
import type { Request, Response } from 'express';
import { AccessTokensService } from '../access-tokens/access-tokens.service.js';

export type McpRequest = Request & { auth?: AuthInfo };

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly tokens: AccessTokensService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<McpRequest>();
    const token = /^Bearer (\S+)$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];
    const identity = token ? await this.tokens.authenticate(token) : null;
    if (!token || !identity) {
      http
        .getResponse<Response>()
        .setHeader(
          'WWW-Authenticate',
          token ? 'Bearer error="invalid_token"' : 'Bearer',
        );
      throw new UnauthorizedException(
        token
          ? 'Access token is invalid, expired or revoked'
          : 'Access token required',
      );
    }
    request.auth = {
      token,
      clientId: identity.tokenId,
      scopes: [],
      expiresAt: identity.expiresAt
        ? Math.floor(identity.expiresAt.getTime() / 1000)
        : undefined,
      extra: { user: identity.user },
    };
    return true;
  }
}
