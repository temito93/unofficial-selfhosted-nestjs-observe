import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsString,
  MaxLength,
} from 'class-validator';
import { canonicalRecipients } from '../domain/report.js';
export class WeeklyEmailSettingsDto {
  @ApiProperty({ type: [String] }) recipients: string[];
  updatedAt: string;
  timeZone: string;
  country: string;
  workerEnabled: boolean;
  @ApiProperty({
    enum: ['ready', 'not_configured', 'invalid'],
    enumName: 'WeeklyEmailSmtpStatus',
  })
  smtpStatus: 'ready' | 'not_configured' | 'invalid';
  schedule: string;
}
export class UpdateWeeklyEmailSettingsDto {
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) && value.every((v) => typeof v === 'string')
      ? canonicalRecipients(value as string[])
      : value,
  )
  @ApiProperty({ type: [String], maxItems: 20 })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(254, { each: true })
  @IsEmail({}, { each: true })
  recipients: string[];
}
export class WeeklyEmailPreviewDto {
  subject: string;
  html: string;
  text: string;
}
