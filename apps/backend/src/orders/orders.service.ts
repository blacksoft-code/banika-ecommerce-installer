import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class OrdersService {
  constructor(private prisma: PrismaService) {}

  // ---------------- Stock ফেরত (cancel হলে) ----------------
  private async restoreStock(
    tx: Prisma.TransactionClient,
    items: {
      productId: string;
      variantId: string | null;
      quantity: number;
      product: { type: string };
    }[],
  ) {
    for (const item of items) {
      if (item.product.type === 'DIGITAL' || item.product.type === 'EXTERNAL') continue;
      if (item.variantId) {
        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { increment: item.quantity } },
        });
      }
      await tx.product.update({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } },
      });
    }
  }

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
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        include: { items: { include: { product: true } } },
      });
      if (!order) {
        throw new NotFoundException('Order not found.');
      }
      if (order.status === status) {
        return order;
      }
      if (order.status === 'CANCELLED') {
        throw new BadRequestException('A cancelled order cannot be changed.');
      }

      if (status === 'CANCELLED') {
        await this.restoreStock(tx, order.items);
      }

      return tx.order.update({
        where: { id },
        data: { status },
        include: { items: true },
      });
    });
  }

  // ---------------- CANCEL (customer, নিজের order) ----------------
  async cancelMyOrder(id: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        include: { items: { include: { product: true } } },
      });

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

      await this.restoreStock(tx, order.items);

      return tx.order.update({
        where: { id },
        data: { status: 'CANCELLED' },
        include: { items: true },
      });
    });
  }

  // ---------------- Admin Dashboard Analytics ----------------
  async getStats() {
    const [totalOrders, pendingOrders, revenueAgg, statusGroups, lowStockCount] =
      await Promise.all([
        this.prisma.order.count(),
        this.prisma.order.count({ where: { status: 'PENDING' } }),
        this.prisma.order.aggregate({
          where: { status: { not: 'CANCELLED' } },
          _sum: { totalAmount: true },
        }),
        this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.product.count({
          where: { stock: { lt: 10 }, type: { in: ['SIMPLE', 'VARIABLE'] }, archivedAt: null },
        }),
      ]);

    const totalRevenue = revenueAgg._sum.totalAmount ?? 0;
    const nonCancelledCount = statusGroups
      .filter((g) => g.status !== 'CANCELLED')
      .reduce((sum, g) => sum + g._count._all, 0);
    const averageOrderValue = nonCancelledCount > 0 ? totalRevenue / nonCancelledCount : 0;

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const recentOrders = await this.prisma.order.findMany({
      where: { createdAt: { gte: sevenDaysAgo }, status: { not: 'CANCELLED' } },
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