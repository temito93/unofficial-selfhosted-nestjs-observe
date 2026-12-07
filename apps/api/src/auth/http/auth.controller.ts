import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { consoleUserDto } from '../../users/http/users.dto.js';
import { Auth } from '../application/auth.service.js';
import type { UserSession } from '../domain/user-session.js';
import {
  AuthSettingsDto,
  AuthStatusDto,
  ChangePasswordDto,
  LoginDto,
  UpdateAuthSettingsDto,
} from './auth.dto.js';
import {
  CurrentConsoleSession,
  RequirePermission,
} from './permission.decorator.js';
import { Public } from './public.decorator.js';
import {
  clearSessionCookie,
  sessionToken,
  setSessionCookie,
} from './session-cookie.js';

@ApiTags('auth')
@RequirePermission('collector.manage')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: Auth) {}
  @Public()
  @Get('session')
  @ApiOperation({
    operationId: 'getSession',
    summary: 'Current console user and bootstrap state',
  })
  @ApiOkResponse({ type: AuthStatusDto })
  async session(@Req() request: Request): Promise<AuthStatusDto> {
    const status = await this.auth.status(sessionToken(request));
    return {
      ...status,
      user: status.user ? consoleUserDto(status.user) : null,
    };
  }
  @Public()
  @Post('login')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'login',
    summary: 'Sign in with an individual account',
  })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  @ApiTooManyRequestsResponse({ description: 'Too many failed sign-ins' })
  async login(
    @Body() body: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    setSessionCookie(
      request,
      response,
      await this.auth.login(body.email, body.password, request.ip ?? 'unknown'),
    );
  }
  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'logout',
    summary: 'Revoke this browser session',
  })
  @ApiNoContentResponse()
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(sessionToken(request));
    clearSessionCookie(request, response);
  }
  @Get('settings')
  @ApiOperation({
    operationId: 'getAuthSettings',
    summary: 'Global session lifetime',
  })
  @ApiOkResponse({ type: AuthSettingsDto })
  settings(): Promise<AuthSettingsDto> {
    return this.auth.settings();
  }
  @Patch('settings')
  @ApiOperation({
    operationId: 'updateAuthSettings',
    summary: 'Change the global session lifetime',
  })
  @ApiOkResponse({ type: AuthSettingsDto })
  updateSettings(
    @Body() body: UpdateAuthSettingsDto,
  ): Promise<AuthSettingsDto> {
    return this.auth.setSessionDays(body.sessionDays);
  }
  @RequirePermission('self')
  @Post('sessions/revoke')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'signOutEverywhere',
    summary: 'Revoke your other browser sessions',
  })
  @ApiNoContentResponse()
  signOutEverywhere(
    @CurrentConsoleSession() session: UserSession,
  ): Promise<void> {
    return this.auth.signOutEverywhere(session);
  }
  @RequirePermission('self')
  @Post('password')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'changeOwnPassword',
    summary: 'Change your password and revoke other sessions',
  })
  @ApiNoContentResponse()
  changePassword(
    @CurrentConsoleSession() session: UserSession,
    @Body() body: ChangePasswordDto,
  ): Promise<void> {
    return this.auth.changePassword(
      session,
      body.currentPassword,
      body.newPassword,
    );
  }
}
