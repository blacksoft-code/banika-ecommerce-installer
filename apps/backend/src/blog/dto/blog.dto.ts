import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { BlogLayout, BlogPostStatus } from '@prisma/client';

export class CreateBlogPostDto {
  @ApiProperty({ example: 'How to choose the right t-shirt' })
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'how-to-choose-the-right-t-shirt' })
  @IsNotEmpty()
  slug: string;

  @ApiPropertyOptional({ example: 'A short summary shown in the blog list.' })
  @IsOptional()
  @IsString()
  excerpt?: string;

  @ApiPropertyOptional({ example: 'http://localhost:3000/uploads/cover.jpg' })
  @IsOptional()
  @IsString()
  coverImage?: string;

  @ApiPropertyOptional({
    example: [
      { type: 'heading', level: 2, text: 'Start with the fabric' },
      { type: 'paragraph', text: 'Cotton is **breathable** and soft.' },
    ],
  })
  @IsOptional()
  @IsArray()
  content?: unknown[];

  @ApiPropertyOptional({ enum: BlogPostStatus, example: 'DRAFT' })
  @IsOptional()
  @IsEnum(BlogPostStatus)
  status?: BlogPostStatus;

  @ApiPropertyOptional({ enum: BlogLayout, example: 'STANDARD' })
  @IsOptional()
  @IsEnum(BlogLayout)
  layout?: BlogLayout;

  @ApiPropertyOptional({ example: '2026-11-01T09:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  publishedAt?: string;

  @ApiPropertyOptional({ example: 'category-id-here' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ example: ['fashion', 'tips'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ example: 'SEO title (optional)' })
  @IsOptional()
  @IsString()
  metaTitle?: string;

  @ApiPropertyOptional({ example: 'SEO description (optional)' })
  @IsOptional()
  @IsString()
  metaDescription?: string;
}

export class UpdateBlogPostDto extends PartialType(CreateBlogPostDto) {}

export class CreateBlogCategoryDto {
  @ApiProperty({ example: 'Style Guides' })
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'style-guides' })
  @IsNotEmpty()
  slug: string;

  @ApiPropertyOptional({ example: 'Tips on what to wear and how.' })
  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateBlogCategoryDto extends PartialType(CreateBlogCategoryDto) {}
