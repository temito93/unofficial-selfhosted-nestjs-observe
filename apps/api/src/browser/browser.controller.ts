import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../auth/http/permission.decorator.js';
import { isUniqueViolation } from '../projects/pg-errors.js';
import { BrowserIngestService } from './browser-ingest.service.js';
import {
  BrowserAppDto,
  BrowserErrorGroupDto,
  BrowserErrorOccurrenceDto,
  BrowserOverviewDto,
  BrowserRequestDto,
  BrowserRequestsQueryDto,
  BrowserRouteStatDto,
  BrowserWindowQueryDto,
  CreateBrowserAppDto,
  UpdateBrowserAppDto,
} from './browser.dto.js';
import { BrowserRepository } from './browser.repository.js';
import { generatePublicKey, normalizeOrigin } from './domain/browser-key.js';

const DEFAULT_HOURS = 24;

function origins(values: string[]): string[] {
  const out = new Set<string>();
  for (const value of values) {
    const origin = normalizeOrigin(value);
    if (!origin) throw new ConflictException(`Not an exact origin: ${value}`);
    out.add(origin);
  }
  return [...out];
}

/** `:project` is the project id or slug. A browser app is one web front end (RUM). */
@ApiTags('browser')
@RequirePermission('telemetry.read')
@Controller('projects/:project/browser-apps')
export class BrowserController {
  constructor(
    private readonly repository: BrowserRepository,
    private readonly ingest: BrowserIngestService,
  ) {}

  private async project(ref: string): Promise<string> {
    const id = await this.repository.projectId(ref);
    if (!id) throw new NotFoundException(`Project ${ref} not found`);
    return id;
  }

  private async app(ref: string, id: string): Promise<BrowserAppDto> {
    const app = await this.repository.getApp(await this.project(ref), id);
    if (!app) throw new NotFoundException(`Browser app ${id} not found`);
    return app;
  }

  @Get()
  @ApiOperation({
    operationId: 'listBrowserApps',
    summary: 'Browser apps of a project',
  })
  @ApiOkResponse({ type: [BrowserAppDto] })
  @ApiNotFoundResponse()
  async list(@Param('project') project: string): Promise<BrowserAppDto[]> {
    return this.repository.listApps(await this.project(project));
  }

  @RequirePermission('projects.manage')
  @Post()
  @ApiOperation({
    operationId: 'createBrowserApp',
    summary:
      'Create a browser app with a new public key and its allowed origins',
  })
  @ApiCreatedResponse({ type: BrowserAppDto })
  @ApiConflictResponse()
  async create(
    @Param('project') project: string,
    @Body() body: CreateBrowserAppDto,
  ): Promise<BrowserAppDto> {
    const projectId = await this.project(project);
    try {
      return await this.repository.createApp(projectId, {
        name: body.name,
        publicKey: generatePublicKey(),
        allowedOrigins: origins(body.allowedOrigins),
        retentionDays: body.retentionDays,
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException(`Browser app ${body.name} already exists`);
      throw error;
    }
  }

  @Get(':appId')
  @ApiOperation({ operationId: 'getBrowserApp', summary: 'One browser app' })
  @ApiOkResponse({ type: BrowserAppDto })
  @ApiNotFoundResponse()
  get(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
  ): Promise<BrowserAppDto> {
    return this.app(project, appId);
  }

  @RequirePermission('projects.manage')
  @Patch(':appId')
  @ApiOperation({
    operationId: 'updateBrowserApp',
    summary: 'Rename, change allowed origins or retention, enable or disable',
  })
  @ApiOkResponse({ type: BrowserAppDto })
  @ApiNotFoundResponse()
  @ApiConflictResponse()
  async update(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
    @Body() body: UpdateBrowserAppDto,
  ): Promise<BrowserAppDto> {
    const before = await this.app(project, appId);
    try {
      const app = await this.repository.updateApp(
        await this.project(project),
        appId,
        {
          name: body.name,
          retentionDays: body.retentionDays,
          enabled: body.enabled,
          allowedOrigins: body.allowedOrigins
            ? origins(body.allowedOrigins)
            : undefined,
        },
      );
      if (!app) throw new NotFoundException(`Browser app ${appId} not found`);
      this.ingest.forget(before.publicKey);
      return app;
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ConflictException(`Browser app ${body.name} already exists`);
      throw error;
    }
  }

  @RequirePermission('projects.manage')
  @Post(':appId/rotate-key')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'rotateBrowserAppKey',
    summary: 'Replace the public key; the old one is refused at once (401)',
  })
  @ApiOkResponse({ type: BrowserAppDto })
  @ApiNotFoundResponse()
  async rotate(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
  ): Promise<BrowserAppDto> {
    const before = await this.app(project, appId);
    const app = await this.repository.updateApp(
      await this.project(project),
      appId,
      { publicKey: generatePublicKey() },
    );
    if (!app) throw new NotFoundException(`Browser app ${appId} not found`);
    this.ingest.forget(before.publicKey);
    return app;
  }

  @RequirePermission('projects.manage')
  @Delete(':appId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteBrowserApp',
    summary: 'Delete a browser app and everything it sent',
  })
  @ApiNoContentResponse()
  @ApiNotFoundResponse()
  async remove(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
  ): Promise<void> {
    const before = await this.app(project, appId);
    await this.repository.deleteApp(await this.project(project), appId);
    this.ingest.forget(before.publicKey);
  }

  @Get(':appId/overview')
  @ApiOperation({
    operationId: 'getBrowserOverview',
    summary:
      'Views, sessions, errors, requests and p75 Web Vitals over the window',
  })
  @ApiOkResponse({ type: BrowserOverviewDto })
  @ApiNotFoundResponse()
  async overview(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
    @Query() query: BrowserWindowQueryDto,
  ): Promise<BrowserOverviewDto> {
    const app = await this.app(project, appId);
    return this.repository.overview(app.id, query.hours ?? DEFAULT_HOURS);
  }

  @Get(':appId/routes')
  @ApiOperation({
    operationId: 'listBrowserRoutes',
    summary: 'Routes by views, with errors and p75 Web Vitals',
  })
  @ApiOkResponse({ type: [BrowserRouteStatDto] })
  @ApiNotFoundResponse()
  async routes(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
    @Query() query: BrowserWindowQueryDto,
  ): Promise<BrowserRouteStatDto[]> {
    const app = await this.app(project, appId);
    return this.repository.routes(app.id, query.hours ?? DEFAULT_HOURS);
  }

  @Get(':appId/errors')
  @ApiOperation({
    operationId: 'listBrowserErrorGroups',
    summary: 'Browser errors grouped by class, code and top functions',
  })
  @ApiOkResponse({ type: [BrowserErrorGroupDto] })
  @ApiNotFoundResponse()
  async errors(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
    @Query() query: BrowserWindowQueryDto,
  ): Promise<BrowserErrorGroupDto[]> {
    const app = await this.app(project, appId);
    return this.repository.errorGroups(app.id, query.hours ?? DEFAULT_HOURS);
  }

  @Get(':appId/errors/:fingerprint')
  @ApiOperation({
    operationId: 'listBrowserErrorOccurrences',
    summary: 'The latest occurrences of one browser error group',
  })
  @ApiOkResponse({ type: [BrowserErrorOccurrenceDto] })
  @ApiNotFoundResponse()
  async occurrences(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
    @Param('fingerprint') fingerprint: string,
    @Query() query: BrowserWindowQueryDto,
  ): Promise<BrowserErrorOccurrenceDto[]> {
    const app = await this.app(project, appId);
    if (!/^[0-9a-f]{32}$/.test(fingerprint))
      throw new NotFoundException('Unknown error group');
    return this.repository.errorOccurrences(
      app.id,
      fingerprint,
      query.hours ?? DEFAULT_HOURS,
    );
  }

  @Get(':appId/requests')
  @ApiOperation({
    operationId: 'listBrowserRequests',
    summary:
      'Recent fetch/XHR requests, each joined to the backend request it reached',
    description:
      'The join: same trace id, and the backend request recorded this request span as its caller (tag trace.parent_span_id).',
  })
  @ApiOkResponse({ type: [BrowserRequestDto] })
  @ApiNotFoundResponse()
  async requests(
    @Param('project') project: string,
    @Param('appId', new ParseUUIDPipe()) appId: string,
    @Query() query: BrowserRequestsQueryDto,
  ): Promise<BrowserRequestDto[]> {
    const projectId = await this.project(project);
    const app = await this.app(project, appId);
    return this.repository.requests(projectId, app.id, {
      hours: query.hours ?? DEFAULT_HOURS,
      failed: query.failed,
      route: query.route,
    });
  }
}
