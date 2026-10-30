import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { AdjustStockDto, UpdateInventorySettingsDto } from './dto/inventory.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators';

type AuthRequest = { user: { userId: string } };

@ApiTags('Inventory')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('summary')
  async summary() {
    return { openAlerts: await this.inventory.openAlertCount() };
  }

  @Get('stock')
  stock(@Query('search') search?: string, @Query('status') status?: string) {
    return this.inventory.listStock({ search, status });
  }

  @Post('adjust')
  adjust(@Req() req: AuthRequest, @Body() dto: AdjustStockDto) {
    return this.inventory.adjust(dto, req.user.userId);
  }

  @Get('movements')
  movements(
    @Query('productId') productId?: string,
    @Query('variantId') variantId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.inventory.listMovements({ productId, variantId, limit });
  }

  @Get('alerts')
  alerts(@Query('status') status?: string) {
    return this.inventory.listAlerts(status);
  }

  @Patch('alerts/:id/resolve')
  resolveAlert(@Param('id') id: string) {
    return this.inventory.resolveAlert(id);
  }

  @Get('reservations')
  reservations() {
    return this.inventory.listReservations();
  }

  @Get('settings')
  getSettings() {
    return this.inventory.getSettings();
  }

  @Patch('settings')
  updateSettings(@Body() dto: UpdateInventorySettingsDto) {
    return this.inventory.updateSettings(dto);
  }

  // timeout check এখনই চালানো (টেস্টের জন্য কাজে লাগে)
  @Post('sweep')
  async sweep() {
    return { cancelled: await this.inventory.sweepTimeouts() };
  }
}
