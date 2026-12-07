import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../auth/http/permission.decorator.js';
import {
  WeeklyEmailRepository,
  WeeklyReportReader,
} from '../application/ports.js';
import { reportingPeriod } from '../domain/period.js';
import { renderWeeklyEmail } from '../domain/render.js';
import { dashboardUrl, mailReadiness } from '../domain/smtp-config.js';
import { WeeklyEmailConfig } from '../weekly-email.config.js';
import {
  UpdateWeeklyEmailSettingsDto,
  WeeklyEmailPreviewDto,
  WeeklyEmailSettingsDto,
} from './weekly-email.dto.js';
@ApiTags('weekly-email')
@RequirePermission('collector.manage')
@Controller('weekly-email')
export class WeeklyEmailController {
  constructor(
    private readonly repository: WeeklyEmailRepository,
    private readonly reader: WeeklyReportReader,
    private readonly config: WeeklyEmailConfig,
  ) {}
  @Get()
  @ApiOperation({
    operationId: 'getWeeklyEmailSettings',
    summary: 'Weekly report recipients and safe deployment readiness',
  })
  @ApiOkResponse({ type: WeeklyEmailSettingsDto })
  async settings(): Promise<WeeklyEmailSettingsDto> {
    const settings = await this.repository.settings();
    return {
      ...settings,
      updatedAt: settings.updatedAt.toISOString(),
      timeZone: this.config.timeZone,
      country: this.config.country,
      workerEnabled: this.config.workerEnabled,
      smtpStatus: mailReadiness(this.config.mail),
      schedule: `Monday 09:00 (${this.config.timeZone})`,
    };
  }
  @Patch()
  @ApiOperation({
    operationId: 'updateWeeklyEmailSettings',
    summary: 'Set the global weekly email recipient list; empty means off',
  })
  @ApiOkResponse({ type: WeeklyEmailSettingsDto })
  async update(
    @Body() body: UpdateWeeklyEmailSettingsDto,
  ): Promise<WeeklyEmailSettingsDto> {
    await this.repository.save(body.recipients);
    return this.settings();
  }
  @Get('preview')
  @ApiOperation({
    operationId: 'getWeeklyEmailPreview',
    summary: 'Render the last complete local week without sending any email',
  })
  @ApiOkResponse({ type: WeeklyEmailPreviewDto })
  async preview(): Promise<WeeklyEmailPreviewDto> {
    try {
      dashboardUrl(this.config.mail.dashboardUrl);
    } catch {
      throw new BadRequestException(
        'Configure OBSERVE_DASHBOARD_URL before previewing the email',
      );
    }
    const period = reportingPeriod(
      new Date(),
      this.config.timeZone,
      this.config.country,
      false,
    )!;
    return renderWeeklyEmail(
      await this.reader.read(period),
      this.config.mail.dashboardUrl,
    );
  }
}
