import { Type } from 'class-transformer';
import { IsArray, IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AttributeValueInputDto {
  @ApiProperty({ example: 'Red' })
  @IsNotEmpty()
  value: string;

  @ApiPropertyOptional({ example: '#ff0000' })
  @IsOptional()
  @IsString()
  colorHex?: string;
}

export class CreateAttributeDto {
  @ApiProperty({ example: 'Color' })
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ type: [AttributeValueInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeValueInputDto)
  values?: AttributeValueInputDto[];
}

export class RenameAttributeDto {
  @ApiProperty({ example: 'Size' })
  @IsNotEmpty()
  name: string;
}

export class UpdateAttributeValueDto {
  @ApiPropertyOptional({ example: 'Dark Red' })
  @IsOptional()
  @IsNotEmpty()
  value?: string;

  @ApiPropertyOptional({ example: '#8b0000' })
  @IsOptional()
  @IsString()
  colorHex?: string;
}