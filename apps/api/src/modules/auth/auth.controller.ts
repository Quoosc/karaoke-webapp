import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FastifyReply } from 'fastify';
import { ApiOperation } from '@nestjs/swagger';

import { Public, Roles } from './auth.decorators';
import { ChangePasswordDto, LoginDto } from './auth.dto';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest } from './auth.types';
import { cookieValue, serializeCookie } from './cookie';
import { Role } from '../../generated/prisma/client';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ operationId: 'login' })
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) reply: FastifyReply) {
    const result = await this.auth.login(body.username, body.password);
    this.setCookies(reply, result.token, result.csrfToken);
    return result.body;
  }

  @Roles(Role.OWNER, Role.CASHIER)
  @Get('me')
  @ApiOperation({ operationId: 'getCurrentUser' })
  current(@Req() request: AuthenticatedRequest) {
    const csrf = cookieValue(
      request.headers.cookie,
      this.config.get<string>('CSRF_COOKIE_NAME', 'karaoke_csrf'),
    );
    return this.auth.current(request.user, csrf ?? '');
  }

  @Roles(Role.OWNER, Role.CASHIER)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'logout' })
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.auth.logout(request.user);
    this.clearCookies(reply);
  }

  @Roles(Role.OWNER, Role.CASHIER)
  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ operationId: 'changeOwnPassword' })
  async changePassword(
    @Req() request: AuthenticatedRequest,
    @Headers('idempotency-key') key: string,
    @Body() body: ChangePasswordDto,
  ) {
    await this.auth.changePassword(request.user, key, body.currentPassword, body.newPassword);
  }

  private setCookies(reply: FastifyReply, sessionToken: string, csrfToken: string) {
    const secure = this.config.get<boolean>('SESSION_COOKIE_SECURE', false);
    const sameSite = this.config.get<string>('SESSION_COOKIE_SAME_SITE', 'strict');
    reply.header('set-cookie', [
      serializeCookie(
        this.config.get<string>('SESSION_COOKIE_NAME', 'karaoke_session'),
        sessionToken,
        { httpOnly: true, secure, sameSite },
      ),
      serializeCookie(this.config.get<string>('CSRF_COOKIE_NAME', 'karaoke_csrf'), csrfToken, {
        secure,
        sameSite,
      }),
    ]);
  }

  private clearCookies(reply: FastifyReply) {
    const secure = this.config.get<boolean>('SESSION_COOKIE_SECURE', false);
    const sameSite = this.config.get<string>('SESSION_COOKIE_SAME_SITE', 'strict');
    reply.header('set-cookie', [
      serializeCookie(this.config.get<string>('SESSION_COOKIE_NAME', 'karaoke_session'), '', {
        httpOnly: true,
        secure,
        sameSite,
        maxAgeSeconds: 0,
      }),
      serializeCookie(this.config.get<string>('CSRF_COOKIE_NAME', 'karaoke_csrf'), '', {
        secure,
        sameSite,
        maxAgeSeconds: 0,
      }),
    ]);
  }
}
