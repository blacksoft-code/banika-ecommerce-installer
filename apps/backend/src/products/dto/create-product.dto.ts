import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductType } from '@prisma/client';

export class CreateProductDto {
  @ApiPropertyOptional({ enum: ProductType, example: 'SIMPLE' })
  @IsOptional()
  @IsEnum(ProductType)
  type?: ProductType;

  @ApiProperty({ example: 'T-Shirt' })
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 't-shirt' })
  @IsNotEmpty()
  slug: string;

  @ApiPropertyOptional({ example: 'TSH-001' })
  @IsOptional()
  @IsString()
  sku?: string;

  @ApiPropertyOptional({ example: 'Soft cotton, everyday fit.' })
  @IsOptional()
  @IsString()
  shortDescription?: string;

  @ApiPropertyOptional({ example: 'A comfortable cotton t-shirt.' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: 599 })
  @IsNumber()
  @Min(0)
  price: number;

  @ApiPropertyOptional({ example: 499 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  discountPrice?: number;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  stock?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  lowStockThreshold?: number;

  @ApiPropertyOptional({ example: 0.3, description: 'Weight in kg' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;

  @ApiPropertyOptional({ example: ['https://example.com/tshirt1.png'] })
  @IsOptional()
  @IsArray()
  images?: string[];

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ example: 'https://partner.example.com/product/123' })
  @IsOptional()
  @IsUrl({ require_protocol: true, require_tld: false })
  externalUrl?: string;

  @ApiPropertyOptional({ example: 'Buy on Partner Store' })
  @IsOptional()
  @IsString()
  externalButtonText?: string;

  @ApiProperty({ example: 'category-id-here' })
  @IsNotEmpty()
  categoryId: string;

  @ApiPropertyOptional({ example: 'brand-id-here' })
  @IsOptional()
  @IsString()
  brandId?: string;

    @ApiPropertyOptional({ example: 'a1b2c3.pdf', description: 'Stored private file name' })
  @IsOptional()
  @IsString()
  digitalFileUrl?: string;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  downloadLimit?: number;
}