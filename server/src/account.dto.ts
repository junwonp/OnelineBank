import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import type { TransformFnParams } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

function trim({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateAccountDto {
  @ApiProperty({ minLength: 1, maxLength: 10, example: 'Fixture' })
  @Transform(trim)
  @IsString()
  @Length(1, 10)
  declare readonly name: string;

  @ApiProperty({ minLength: 1, maxLength: 10, example: 'Demo' })
  @Transform(trim)
  @IsString()
  @Length(1, 10)
  declare readonly bank: string;

  @ApiProperty({ type: String, pattern: '^[\\d-]{10,20}$', example: '0000123456' })
  @IsString()
  @Matches(/^[\d-]{10,20}$/)
  declare readonly account: string;
}

export class UpdateAccountDto extends PartialType(CreateAccountDto, {
  skipNullProperties: false,
}) {}

export class AccountDto extends CreateAccountDto {
  @ApiProperty({ type: String, format: 'uuid' })
  declare readonly id: string;

  @ApiProperty({ description: 'Spoofable demo partition, NOT authenticated identity.' })
  declare readonly uid: string;
}
