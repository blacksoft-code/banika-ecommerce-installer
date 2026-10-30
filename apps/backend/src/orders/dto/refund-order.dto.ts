import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class RefundOrderDto {
  @ApiPropertyOptional({ example: 'Customer returned the item' })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({ example: true, description: 'Return the items to stock' })
  @IsOptional()
  @IsBoolean()
  restock?: boolean;
}
