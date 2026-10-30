import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StockDeductionMode } from '@prisma/client';

export enum StockAdjustMode {
  SET = 'SET',
  ADD = 'ADD',
  REMOVE = 'REMOVE',
}

export class AdjustStockDto {
  @ApiProperty({ example: 'product-id-here' })
  @IsNotEmpty()
  @IsString()
  productId: string;

  @ApiPropertyOptional({ example: 'variant-id-for-variable-products' })
  @IsOptional()
  @IsString()
  variantId?: string;

  @ApiProperty({ enum: StockAdjustMode, example: 'ADD' })
  @IsEnum(StockAdjustMode)
  mode: StockAdjustMode;

  @ApiProperty({ example: 10 })
  @IsInt()
  @Min(0)
  quantity: number;

  @ApiPropertyOptional({ example: 'New shipment received' })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class UpdateInventorySettingsDto {
  @ApiPropertyOptional({ enum: StockDeductionMode, example: 'CHECKOUT' })
  @IsOptional()
  @IsEnum(StockDeductionMode)
  stockDeductionMode?: StockDeductionMode;

  @ApiPropertyOptional({ example: 60, description: '0 = never auto-cancel' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10080)
  reservationTimeoutMinutes?: number;
}
