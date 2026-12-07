import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { UserSession } from '../../auth/domain/user-session.js';
import {
  CurrentConsoleSession,
  RequirePermission,
} from '../../auth/http/permission.decorator.js';
import { decodeCursor, UUID_ID } from '../../telemetry/common/cursor.js';
import { CursorQueryDto } from '../../telemetry/common/query.dto.js';
import { UsersRepository } from '../application/ports.js';
import { UsersService } from '../application/users.service.js';
import {
  ConsoleUserDto,
  consoleUserDto,
  ConsoleUserPageDto,
  CreateConsoleUserDto,
  CreatedConsoleUserDto,
  UpdateConsoleUserDto,
  UserAuditPageDto,
} from './users.dto.js';

@ApiTags('console-users')
@RequirePermission('users.manage')
@Controller('admin/users')
export class ConsoleUsersController {
  constructor(
    private readonly users: UsersService,
    private readonly repository: UsersRepository,
  ) {}
  @Get()
  @ApiOperation({
    operationId: 'listConsoleUsers',
    summary: 'List internal console users',
  })
  @ApiOkResponse({ type: ConsoleUserPageDto })
  async list(@Query() query: CursorQueryDto): Promise<ConsoleUserPageDto> {
    const page = await this.repository.list({
      limit: query.limit ?? 50,
      cursor: decodeCursor(query.cursor, UUID_ID),
    });
    return {
      items: page.items.map(consoleUserDto),
      nextCursor: page.nextCursor,
    };
  }
  @Get('audit')
  @ApiOperation({
    operationId: 'listConsoleUserAudit',
    summary: 'User security management history',
  })
  @ApiOkResponse({ type: UserAuditPageDto })
  async audit(@Query() query: CursorQueryDto): Promise<UserAuditPageDto> {
    const page = await this.repository.auditList({
      limit: query.limit ?? 50,
      cursor: decodeCursor(query.cursor, UUID_ID),
    });
    return {
      items: page.items.map((event) => ({
        ...event,
        createdAt: event.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    };
  }
  @Post()
  @ApiOperation({
    operationId: 'createConsoleUser',
    summary: 'Create a user and email their temporary password',
  })
  @ApiCreatedResponse({ type: CreatedConsoleUserDto })
  async create(
    @CurrentConsoleSession() session: UserSession,
    @Body() body: CreateConsoleUserDto,
  ): Promise<CreatedConsoleUserDto> {
    const result = await this.users.create(session.user.id, body);
    return {
      user: consoleUserDto(result.user),
      message: result.message,
    };
  }
  @Patch(':userId')
  @ApiOperation({
    operationId: 'updateConsoleUser',
    summary: 'Change a user role or active status',
  })
  @ApiOkResponse({ type: ConsoleUserDto })
  async update(
    @CurrentConsoleSession() session: UserSession,
    @Param('userId', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateConsoleUserDto,
  ): Promise<ConsoleUserDto> {
    return consoleUserDto(await this.users.update(session.user.id, id, body));
  }
  @Post(':userId/reset-password')
  @ApiOperation({
    operationId: 'resetConsoleUserPassword',
    summary: 'Revoke sessions and email a temporary password',
  })
  @ApiCreatedResponse({ type: CreatedConsoleUserDto })
  async reset(
    @CurrentConsoleSession() session: UserSession,
    @Param('userId', new ParseUUIDPipe()) id: string,
  ): Promise<CreatedConsoleUserDto> {
    const result = await this.users.resetPassword(session.user.id, id);
    return {
      user: consoleUserDto(result.user),
      message: result.message,
    };
  }
}
