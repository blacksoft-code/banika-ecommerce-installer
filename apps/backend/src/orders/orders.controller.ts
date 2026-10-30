import { Body, Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { RefundOrderDto } from './dto/refund-order.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators';

type AuthRequest = { user: { userId: string; email: string; role: string } };

@ApiTags('Orders')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get('my')
  findMine(@Req() req: AuthRequest) {
    return this.ordersService.findMine(req.user.userId);
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Get()
  findAll() {
    return this.ordersService.findAll();
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Get('stats/summary')
  getStats() {
    return this.ordersService.getStats();
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.ordersService.findOne(id, req.user);
  }

  @Patch(':id/cancel')
  cancelMyOrder(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.ordersService.cancelMyOrder(id, req.user.userId);
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Patch(':id/status')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateOrderStatusDto) {
    return this.ordersService.updateStatus(id, dto.status);
  }

  // Payment confirm (পরে gateway webhook-ও এই মেথডই ডাকবে)
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Patch(':id/mark-paid')
  markPaid(@Param('id') id: string) {
    return this.ordersService.markPaid(id);
  }

  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  @Patch(':id/refund')
  refund(@Param('id') id: string, @Body() dto: RefundOrderDto) {
    return this.ordersService.refund(id, dto);
  }
}
