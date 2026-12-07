import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PERMISSIONS, type Permission } from '../../users/domain/user.js';
import { ConsoleUserDto } from '../../users/http/users.dto.js';
import { MAX_SESSION_DAYS, MIN_SESSION_DAYS } from '../domain/session.js';
export class AuthStatusDto {
  enabled: boolean;
  authenticated: boolean;
  setupRequired: boolean;
  @ApiProperty({
    enum: PERMISSIONS,
    enumName: 'ConsolePermission',
    isArray: true,
  })
  permissions: Permission[];
  @ApiProperty({ type: ConsoleUserDto, nullable: true })
  user: ConsoleUserDto | null;
}
export class LoginDto {
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @MinLength(1) @MaxLength(1024) password: string;
}
export class ChangePasswordDto {
  @IsString() @MinLength(1) @MaxLength(1024) currentPassword: string;
  @IsString() @MinLength(12) @MaxLength(1024) newPassword: string;
}
export class AuthSettingsDto {
  enabled: boolean;
  sessionDays: number;
}
export class UpdateAuthSettingsDto {
  @IsInt() @Min(MIN_SESSION_DAYS) @Max(MAX_SESSION_DAYS) sessionDays: number;
}
