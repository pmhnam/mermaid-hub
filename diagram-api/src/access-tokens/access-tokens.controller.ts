import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { AccessTokensService } from './access-tokens.service.js';
import { CreateAccessTokenDto } from './dto/create-access-token.dto.js';

// Guarded by the session JWT only, so an access token can never mint another.
@UseGuards(JwtAuthGuard)
@Controller('auth/access-tokens')
export class AccessTokensController {
  constructor(private readonly tokens: AccessTokensService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.tokens.list(user.id);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAccessTokenDto,
  ) {
    return this.tokens.create(user.id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tokens.remove(user.id, id);
  }
}
