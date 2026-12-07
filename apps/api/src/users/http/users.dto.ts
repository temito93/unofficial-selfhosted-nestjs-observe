import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { USER_ROLES, type ConsoleUser, type UserRole } from '../domain/user.js';

export class ConsoleUserDto {
  id: string;
  email: string;
  displayName: string;
  @ApiProperty({ enum: USER_ROLES, enumName: 'ConsoleUserRole' })
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}
export function consoleUserDto(user: ConsoleUser): ConsoleUserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}
export class ConsoleUserPageDto {
  @ApiProperty({ type: [ConsoleUserDto] }) items: ConsoleUserDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor: string | null;
}
export class CreateConsoleUserDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  displayName: string;
  @ApiProperty({ enum: USER_ROLES, enumName: 'ConsoleUserRole' })
  @IsIn(USER_ROLES)
  role: UserRole;
}
export class UpdateConsoleUserDto {
  @ApiProperty({
    enum: USER_ROLES,
    enumName: 'ConsoleUserRole',
    required: false,
  })
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsIn(USER_ROLES)
  role?: UserRole;
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
export class CreatedConsoleUserDto {
  @ApiProperty({ type: ConsoleUserDto }) user: ConsoleUserDto;
  /** The temporary credential is sent only to the user’s email, never returned. */
  message: string;
}
export class UserAuditEventDto {
  id: string;
  @ApiProperty({ type: String, nullable: true }) actorId: string | null;
  @ApiProperty({ type: String, nullable: true }) targetUserId: string | null;
  action: string;
  createdAt: string;
}
export class UserAuditPageDto {
  @ApiProperty({ type: [UserAuditEventDto] }) items: UserAuditEventDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor: string | null;
}
