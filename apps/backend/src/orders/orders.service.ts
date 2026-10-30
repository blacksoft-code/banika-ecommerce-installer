import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { RefundOrderDto } from './dto/refund-order.dto';

const CONFIRMED_STATUSES: OrderStatus[] = ['PROCESSING', 'SHIPPED', 'DELIVERED'];

@Injectable()
export class OrdersService {
  constructor(
    private prisma: PrismaService,
    private inventory: InventoryService,
  ) {}

  // ---------------- READ ----------------
  findMine(userId: string) {
    return this.prisma.order.findMany({
      where: { userId },
      include: { items: { include: { product: true, downloads: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  findAll() {
    return this.prisma.order.findMany({
      include: {
        items: { include: { product: true } },
        user: { select: { id: true, name: true, email: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, user: { userId: string; role: string }) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: { include: { product: true, downloads: true } } },
    });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    if (user.role !== 'ADMIN' && order.userId !== user.userId) {
      throw new ForbiddenException('You cannot access this order.');
    }
    return order;
  }

  // ---------------- UPDATE STATUS (admin) ----------------
  async updateStatus(id: string, status: OrderStatus) {
    if (status === 'REFUNDED') {
      throw new BadRequestException('Use the refund action to refund an order.');
    }

    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({ where: { id } });
        if (!order) {
          throw new NotFoundException('Order not found.');
        }
        if (order.status === status) {
          return order;
        }
        if (order.status === 'CANCELLED') {
          throw new BadRequestException('A cancelled order cannot be changed.');
        }
        if (order.status === 'REFUNDED') {
          throw new BadRequestException('A refunded order cannot be changed.');
        }

        if (status === 'CANCELLED') {
          await this.inventory.releaseOrderStock(tx, id, 'CANCEL_RESTOCK');
          return tx.order.update({
            where: { id },
            data: { status, cancelReason: 'Cancelled by admin' },
            include: { items: true },
          });
        }

        // Confirm করলে reservation আসল deduct-এ রূপ নেয়
        if (CONFIRMED_STATUSES.includes(status)) {
          await this.inventory.convertReservations(tx, id);
        }

        return tx.order.update({
          where: { id },
          data: { status },
          include: { items: true },
        });
      },
      { timeout: 15000 },
    );
  }

  // ---------------- CANCEL (customer, নিজের order) ----------------
  async cancelMyOrder(id: string, userId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({ where: { id } });

        if (!order) {
          throw new NotFoundException('Order not found.');
        }
        if (order.userId !== userId) {
          throw new ForbiddenException('You cannot cancel this order.');
        }
        if (!['PENDING', 'PROCESSING'].includes(order.status)) {
          throw new BadRequestException(
            `Order cannot be cancelled once it is ${order.status.toLowerCase()}.`,
          );
        }

        await this.inventory.releaseOrderStock(tx, id, 'CANCEL_RESTOCK');

        return tx.order.update({
          where: { id },
          data: { status: 'CANCELLED', cancelReason: 'Cancelled by customer' },
          include: { items: true },
        });
      },
      { timeout: 15000 },
    );
  }

  // ---------------- MARK PAID (payment confirmation) ----------------
  async markPaid(id: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({ where: { id } });
        if (!order) {
          throw new NotFoundException('Order not found.');
        }
        if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
          throw new BadRequestException('A cancelled or refunded order cannot be marked as paid.');
        }
        if (order.isPaid) {
          return order;
        }

        // PAYMENT mode হলে এখানেই reservation → আসল stock deduct
        await this.inventory.convertReservations(tx, id);

        return tx.order.update({
          where: { id },
          data: { isPaid: true, paidAt: new Date() },
          include: { items: true },
        });
      },
      { timeout: 15000 },
    );
  }

  // ---------------- REFUND (admin) ----------------
  async refund(id: string, dto: RefundOrderDto) {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({ where: { id } });
        if (!order) {
          throw new NotFoundException('Order not found.');
        }
        if (order.status === 'CANCELLED') {
          throw new BadRequestException('A cancelled order cannot be refunded.');
        }
        if (order.status === 'REFUNDED') {
          throw new BadRequestException('This order is already refunded.');
        }

        await this.inventory.releaseOrderStock(tx, id, 'REFUND_RESTOCK', {
          restock: dto.restock ?? true,
        });

        return tx.order.update({
          where: { id },
          data: {
            status: 'REFUNDED',
            refundedAt: new Date(),
            refundReason: dto.reason?.trim() || null,
          },
          include: { items: true },
        });
      },
      { timeout: 15000 },
    );
  }

  // ---------------- Admin Dashboard Analytics ----------------
  async getStats() {
    const [totalOrders, pendingOrders, revenueAgg, statusGroups, lowStockCount] =
      await Promise.all([
        this.prisma.order.count(),
        this.prisma.order.count({ where: { status: 'PENDING' } }),
        this.prisma.order.aggregate({
          where: { status: { notIn: ['CANCELLED', 'REFUNDED'] } },
          _sum: { totalAmount: true },
        }),
        this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
        this.inventory.openAlertCount(),
      ]);

    const totalRevenue = revenueAgg._sum.totalAmount ?? 0;
    const countedOrders = statusGroups
      .filter((g) => g.status !== 'CANCELLED' && g.status !== 'REFUNDED')
      .reduce((sum, g) => sum + g._count._all, 0);
    const averageOrderValue = countedOrders > 0 ? totalRevenue / countedOrders : 0;

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const recentOrders = await this.prisma.order.findMany({
      where: { createdAt: { gte: sevenDaysAgo }, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
      select: { totalAmount: true, createdAt: true },
    });

    const revenueByDay: { date: string; total: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const day = new Date();
      day.setDate(day.getDate() - i);
      const dayKey = day.toISOString().slice(0, 10);
      const total = recentOrders
        .filter((o) => o.createdAt.toISOString().slice(0, 10) === dayKey)
        .reduce((sum, o) => sum + o.totalAmount, 0);
      revenueByDay.push({ date: dayKey, total });
    }

    return {
      totalRevenue,
      totalOrders,
      pendingOrders,
      averageOrderValue,
      lowStockCount,
      ordersByStatus: statusGroups.map((g) => ({ status: g.status, count: g._count._all })),
      revenueByDay,
    };
  }
}
