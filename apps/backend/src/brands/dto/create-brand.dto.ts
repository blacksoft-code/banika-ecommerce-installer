import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateBrandDto {
  @ApiProperty({ example: 'Nike' })
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'nike' })
  @IsNotEmpty()
  slug: string;

  @ApiPropertyOptional({ example: 'http://localhost:3000/uploads/nike.png' })
  @IsOptional()
  @IsString()
  logo?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}