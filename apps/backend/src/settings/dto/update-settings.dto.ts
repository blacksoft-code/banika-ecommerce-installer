import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateSettingsDto {
  @ApiPropertyOptional({ example: 'Banika Store' })
  @IsOptional()
  @IsString()
  businessName?: string;

  @ApiPropertyOptional({ example: 'http://localhost:3000/uploads/logo.png' })
  @IsOptional()
  @IsString()
  businessLogo?: string;

  @ApiPropertyOptional({ example: 'contact@banika.com' })
  @IsOptional()
  @IsString()
  businessEmail?: string;

  @ApiPropertyOptional({ example: '01700000000' })
  @IsOptional()
  @IsString()
  businessPhone?: string;

  @ApiPropertyOptional({ example: 'A modern online store for everyday needs.' })
  @IsOptional()
  @IsString()
  businessInfo?: string;

  @ApiPropertyOptional({ example: 'http://localhost:3000/uploads/favicon.png' })
  @IsOptional()
  @IsString()
  favicon?: string;

  @ApiPropertyOptional({ example: 'Shop quality everyday essentials at honest prices.' })
  @IsOptional()
  @IsString()
  metaDescription?: string;

  @ApiPropertyOptional({ example: 'online store, bangladesh, essentials' })
  @IsOptional()
  @IsString()
  metaKeywords?: string;
}