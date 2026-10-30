import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, StockDeductionMode, StockMovementType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdjustStockDto,
  StockAdjustMode,
  UpdateInventorySettingsDto,
} from './dto/inventory.dto';

type Db = Prisma.TransactionClient;
type Ref = { productId: string; variantId?: string | null };

const variantInclude = {
  attributes: { include: { attributeValue: { include: { attribute: true } } } },
} satisfies Prisma.ProductVariantInclude;

type VariantWithAttrs = Prisma.ProductVariantGetPayload<{ include: typeof variantInclude }>;

function labelOf(variant: VariantWithAttrs | null | undefined): string | null {
  if (!variant) return null;
  return [...variant.attributes]
    .sort((a, b) => a.attributeValue.attribute.name.localeCompare(b.attributeValue.attribute.name))
    .map((a) => `${a.attributeValue.attribute.name}: ${a.attributeValue.value}`)
    .join(', ');
}

@Injectable()
export class InventoryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InventoryService.name);
  private timer?: NodeJS.Timeout;

  constructor(private prisma: PrismaService) {}

  // ---------------- Timeout sweep: প্রতি ১ মিনিটে চলে ----------------
  onModuleInit() {
    this.timer = setInterval(() => {
      this.sweepTimeouts().catch((err) => this.logger.error('Timeout sweep failed', err));
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  // ---------------- Settings ----------------
  async getSettings(db: Db = this.prisma) {
    const s = await db.settings.findFirst();
    return {
      stockDeductionMode: (s?.stockDeductionMode ?? 'CHECKOUT') as StockDeductionMode,
      reservationTimeoutMinutes: s?.reservationTimeoutMinutes ?? 60,
    };
  }

  async updateSettings(dto: UpdateInventorySettingsDto) {
    const data: Prisma.SettingsUpdateInput = {};
    if (dto.stockDeductionMode) data.stockDeductionMode = dto.stockDeductionMode;
    if (dto.reservationTimeoutMinutes !== undefined) {
      data.reservationTimeoutMinutes = dto.reservationTimeoutMinutes;
    }

    const existing = await this.prisma.settings.findFirst();
    if (existing) {
      await this.prisma.settings.update({ where: { id: existing.id }, data });
    } else {
      await this.prisma.settings.create({ data: data as Prisma.SettingsCreateInput });
    }
    return this.getSettings();
  }

  // ---------------- Low-level helpers ----------------
  activeReservationWhere(): Prisma.StockReservationWhereInput {
    return {
      status: 'ACTIVE',
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    };
  }

  private async lockRow(tx: Db, ref: Ref) {
    if (ref.variantId) {
      await tx.$queryRaw`SELECT "id" FROM "ProductVariant" WHERE "id" = ${ref.variantId} FOR UPDATE`;
    } else {
      await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${ref.productId} FOR UPDATE`;
    }
  }

  private async readStock(db: Db, ref: Ref): Promise<number | null> {
    if (ref.variantId) {
      const v = await db.productVariant.findUnique({
        where: { id: ref.variantId },
        select: { stock: true },
      });
      return v ? v.stock : null;
    }
    const p = await db.product.findUnique({ where: { id: ref.productId }, select: { stock: true } });
    return p ? p.stock : null;
  }

  async reservedQuantity(db: Db, ref: Ref): Promise<number> {
    const agg = await db.stockReservation.aggregate({
      where: {
        productId: ref.productId,
        variantId: ref.variantId ?? null,
        ...this.activeReservationWhere(),
      },
      _sum: { quantity: true },
    });
    return agg._sum.quantity ?? 0;
  }

  // বিক্রির জন্য আসলে কতটা আছে (on-hand − active reservation)
  async available(db: Db, productId: string, variantId?: string | null): Promise<number> {
    const stock = await this.readStock(db, { productId, variantId });
    if (stock === null) return 0;
    const reserved = await this.reservedQuantity(db, { productId, variantId });
    return Math.max(0, stock - reserved);
  }

  private async writeMovement(
    db: Db,
    a: Ref & {
      type: StockMovementType;
      change: number;
      stockAfter: number;
      reason?: string | null;
      orderId?: string | null;
      actorId?: string | null;
    },
  ) {
    if (a.change === 0) return;
    await db.stockMovement.create({
      data: {
        productId: a.productId,
        variantId: a.variantId ?? null,
        type: a.type,
        change: a.change,
        stockAfter: a.stockAfter,
        reason: a.reason ?? null,
        orderId: a.orderId ?? null,
        actorId: a.actorId ?? null,
      },
    });
  }

  // stock threshold-এ নামলে alert খোলে, উপরে উঠলে নিজে থেকে বন্ধ করে
  private async refreshAlert(db: Db, ref: Ref, stockAfter: number, threshold: number) {
    const open = await db.stockAlert.findFirst({
      where: { productId: ref.productId, variantId: ref.variantId ?? null, status: 'OPEN' },
    });

    if (stockAfter <= threshold) {
      if (open) {
        await db.stockAlert.update({
          where: { id: open.id },
          data: { stock: stockAfter, threshold },
        });
      } else {
        await db.stockAlert.create({
          data: {
            productId: ref.productId,
            variantId: ref.variantId ?? null,
            stock: stockAfter,
            threshold,
          },
        });
      }
    } else if (open) {
      await db.stockAlert.update({
        where: { id: open.id },
        data: { status: 'RESOLVED', resolvedAt: new Date() },
      });
    }
  }

  // stock সরাসরি বদলে ফেলার পর (product form থেকে) শুধু log + alert রাখার জন্য
  async recordChange(
    db: Db,
    a: Ref & {
      change: number;
      stockAfter: number;
      type: StockMovementType;
      reason?: string | null;
      orderId?: string | null;
      actorId?: string | null;
    },
  ) {
    const product = await db.product.findUnique({
      where: { id: a.productId },
      select: { lowStockThreshold: true },
    });
    if (!product) return;
    await this.writeMovement(db, a);
    await this.refreshAlert(db, a, a.stockAfter, product.lowStockThreshold);
  }

  // stock বদলায় + movement লেখে + alert আপডেট করে
  async applyDelta(
    tx: Db,
    a: Ref & {
      change: number;
      type: StockMovementType;
      reason?: string | null;
      orderId?: string | null;
      actorId?: string | null;
    },
  ): Promise<number> {
    let stockAfter: number;
    let threshold: number;

    if (a.variantId) {
      const v = await tx.productVariant.update({
        where: { id: a.variantId },
        data: { stock: { increment: a.change } },
        select: { stock: true },
      });
      const p = await tx.product.update({
        where: { id: a.productId },
        data: { stock: { increment: a.change } },
        select: { lowStockThreshold: true },
      });
      stockAfter = v.stock;
      threshold = p.lowStockThreshold;
    } else {
      const p = await tx.product.update({
        where: { id: a.productId },
        data: { stock: { increment: a.change } },
        select: { stock: true, lowStockThreshold: true },
      });
      stockAfter = p.stock;
      threshold = p.lowStockThreshold;
    }

    await this.writeMovement(tx, { ...a, stockAfter });
    await this.refreshAlert(tx, a, stockAfter, threshold);
    return stockAfter;
  }

  // ---------------- Checkout: stock দাবি করা (deduct অথবা reserve) ----------------
  async claim(
    tx: Db,
    a: Ref & {
      quantity: number;
      orderId: string;
      label: string;
      mode: StockDeductionMode;
      expiresAt?: Date | null;
    },
  ) {
    await this.lockRow(tx, a);

    const stock = await this.readStock(tx, a);
    const reserved = await this.reservedQuantity(tx, a);
    if (stock === null || stock - reserved < a.quantity) {
      throw new BadRequestException(`Not enough stock for "${a.label}".`);
    }

    if (a.mode === 'PAYMENT') {
      await tx.stockReservation.create({
        data: {
          orderId: a.orderId,
          productId: a.productId,
          variantId: a.variantId ?? null,
          quantity: a.quantity,
          expiresAt: a.expiresAt ?? null,
        },
      });
      return;
    }

    await this.applyDelta(tx, {
      productId: a.productId,
      variantId: a.variantId,
      change: -a.quantity,
      type: 'SALE',
      orderId: a.orderId,
    });
  }

  // Payment/confirmation এলে reservation → আসল deduct
  async convertReservations(tx: Db, orderId: string) {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: { id: true, stockDeducted: true },
    });
    if (!order || order.stockDeducted) return;

    const reservations = await tx.stockReservation.findMany({
      where: { orderId, status: 'ACTIVE' },
    });

    for (const r of reservations) {
      const ref = { productId: r.productId, variantId: r.variantId };
      await this.lockRow(tx, ref);
      const stock = await this.readStock(tx, ref);
      if (stock === null || stock < r.quantity) {
        throw new BadRequestException('Not enough stock to confirm this order.');
      }
      await this.applyDelta(tx, {
        ...ref,
        change: -r.quantity,
        type: 'SALE',
        orderId,
      });
      await tx.stockReservation.update({
        where: { id: r.id },
        data: { status: 'CONVERTED' },
      });
    }

    await tx.order.update({ where: { id: orderId }, data: { stockDeducted: true } });
  }

  // Cancel / Refund / Timeout: stock ফেরত অথবা reservation ছেড়ে দেওয়া
  async releaseOrderStock(
    tx: Db,
    orderId: string,
    type: 'CANCEL_RESTOCK' | 'REFUND_RESTOCK' | 'TIMEOUT_RESTOCK',
    opts: { restock?: boolean } = {},
  ) {
    const restock = opts.restock ?? true;

    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: { include: { product: { select: { type: true } } } } },
    });
    if (!order) return;

    if (order.stockDeducted && restock) {
      for (const item of order.items) {
        if (item.product.type !== 'SIMPLE' && item.product.type !== 'VARIABLE') continue;
        await this.lockRow(tx, { productId: item.productId, variantId: item.variantId });
        await this.applyDelta(tx, {
          productId: item.productId,
          variantId: item.variantId,
          change: item.quantity,
          type,
          orderId,
        });
      }
      await tx.order.update({ where: { id: orderId }, data: { stockDeducted: false } });
    }

    await tx.stockReservation.updateMany({
      where: { orderId, status: 'ACTIVE' },
      data: { status: type === 'TIMEOUT_RESTOCK' ? 'EXPIRED' : 'RELEASED' },
    });
  }

  // ---------------- Timeout: online payment-এর অপেক্ষায় থাকা order নিজে থেকে cancel ----------------
  async sweepTimeouts(): Promise<number> {
    const { reservationTimeoutMinutes } = await this.getSettings();
    if (reservationTimeoutMinutes <= 0) return 0;

    const cutoff = new Date(Date.now() - reservationTimeoutMinutes * 60_000);

    // COD (এবং paymentMethod ফাঁকা) order এই নিয়মের বাইরে
    const stale = await this.prisma.order.findMany({
      where: {
        status: 'PENDING',
        isPaid: false,
        createdAt: { lt: cutoff },
        paymentMethod: { not: 'COD' },
      },
      select: { id: true },
    });

    let cancelled = 0;
    for (const { id } of stale) {
      await this.prisma.$transaction(
        async (tx) => {
          const res = await tx.order.updateMany({
            where: { id, status: 'PENDING', isPaid: false },
            data: { status: 'CANCELLED', cancelReason: 'Payment timeout' },
          });
          if (res.count === 0) return;
          await this.releaseOrderStock(tx, id, 'TIMEOUT_RESTOCK');
          cancelled++;
        },
        { timeout: 20000 },
      );
    }

    if (cancelled > 0) this.logger.log(`Auto-cancelled ${cancelled} unpaid order(s) after timeout.`);
    return cancelled;
  }

  // ---------------- Admin: manual adjustment ----------------
  async adjust(dto: AdjustStockDto, actorId?: string) {
    const product = await this.prisma.product.findUnique({ where: { id: dto.productId } });
    if (!product) throw new NotFoundException('Product not found.');
    if (product.type !== 'SIMPLE' && product.type !== 'VARIABLE') {
      throw new BadRequestException('This product type does not track stock.');
    }
    if (product.type === 'VARIABLE' && !dto.variantId) {
      throw new BadRequestException('Choose a variant to adjust.');
    }
    if (product.type === 'SIMPLE' && dto.variantId) {
      throw new BadRequestException('This product has no variants.');
    }

    const ref = { productId: dto.productId, variantId: dto.variantId ?? null };

    await this.prisma.$transaction(
      async (tx) => {
        if (ref.variantId) {
          const v = await tx.productVariant.findFirst({
            where: { id: ref.variantId, productId: ref.productId },
          });
          if (!v) throw new NotFoundException('Variant not found.');
        }

        await this.lockRow(tx, ref);
        const current = (await this.readStock(tx, ref)) ?? 0;
        const reserved = await this.reservedQuantity(tx, ref);

        const target =
          dto.mode === StockAdjustMode.SET
            ? dto.quantity
            : dto.mode === StockAdjustMode.ADD
              ? current + dto.quantity
              : current - dto.quantity;

        if (target < 0) throw new BadRequestException('Stock cannot go below zero.');
        if (target < reserved) {
          throw new BadRequestException(
            `Stock cannot go below the reserved quantity (${reserved}).`,
          );
        }

        const change = target - current;
        if (change === 0) return;

        await this.applyDelta(tx, {
          ...ref,
          change,
          type: 'ADJUSTMENT',
          reason: dto.reason?.trim() || null,
          actorId,
        });
      },
      { timeout: 15000 },
    );

    return { message: 'Stock updated.' };
  }

  // ---------------- Admin: read APIs ----------------
  async listStock(q: { search?: string; status?: string }) {
    const products = await this.prisma.product.findMany({
      where: { type: { in: ['SIMPLE', 'VARIABLE'] }, archivedAt: null },
      include: { variants: { include: variantInclude, orderBy: { createdAt: 'asc' } } },
      orderBy: { name: 'asc' },
    });

    const grouped = await this.prisma.stockReservation.groupBy({
      by: ['productId', 'variantId'],
      where: this.activeReservationWhere(),
      _sum: { quantity: true },
    });

    const reservedOf = (productId: string, variantId: string | null) =>
      grouped.find((g) => g.productId === productId && (g.variantId ?? null) === variantId)?._sum
        .quantity ?? 0;

    const statusOf = (stock: number, threshold: number) =>
      stock <= 0 ? 'OUT' : stock <= threshold ? 'LOW' : 'OK';

    const rows: {
      key: string;
      productId: string;
      variantId: string | null;
      name: string;
      variantLabel: string | null;
      sku: string | null;
      type: string;
      stock: number;
      reserved: number;
      available: number;
      threshold: number;
      isActive: boolean;
      status: 'OUT' | 'LOW' | 'OK';
    }[] = [];

    for (const p of products) {
      if (p.type === 'SIMPLE') {
        const reserved = reservedOf(p.id, null);
        rows.push({
          key: p.id,
          productId: p.id,
          variantId: null,
          name: p.name,
          variantLabel: null,
          sku: p.sku,
          type: p.type,
          stock: p.stock,
          reserved,
          available: Math.max(0, p.stock - reserved),
          threshold: p.lowStockThreshold,
          isActive: p.isActive,
          status: statusOf(p.stock, p.lowStockThreshold),
        });
      } else {
        for (const v of p.variants) {
          const reserved = reservedOf(p.id, v.id);
          rows.push({
            key: v.id,
            productId: p.id,
            variantId: v.id,
            name: p.name,
            variantLabel: labelOf(v),
            sku: v.sku,
            type: p.type,
            stock: v.stock,
            reserved,
            available: Math.max(0, v.stock - reserved),
            threshold: p.lowStockThreshold,
            isActive: p.isActive && v.isActive,
            status: statusOf(v.stock, p.lowStockThreshold),
          });
        }
      }
    }

    const search = q.search?.trim().toLowerCase();
    return rows.filter((r) => {
      if (q.status === 'low' && r.status === 'OK') return false;
      if (!search) return true;
      return (
        r.name.toLowerCase().includes(search) ||
        (r.variantLabel ?? '').toLowerCase().includes(search) ||
        (r.sku ?? '').toLowerCase().includes(search)
      );
    });
  }

  async listMovements(q: { productId?: string; variantId?: string; limit?: string }) {
    const limit = Math.min(500, Math.max(1, parseInt(q.limit ?? '100', 10) || 100));
    const movements = await this.prisma.stockMovement.findMany({
      where: {
        ...(q.productId ? { productId: q.productId } : {}),
        ...(q.variantId ? { variantId: q.variantId } : {}),
      },
      include: {
        product: { select: { name: true } },
        variant: { include: variantInclude },
        order: { select: { orderNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return movements.map((m) => ({
      id: m.id,
      createdAt: m.createdAt,
      type: m.type,
      change: m.change,
      stockAfter: m.stockAfter,
      reason: m.reason,
      name: m.product.name,
      variantLabel: labelOf(m.variant),
      orderNumber: m.order?.orderNumber ?? null,
    }));
  }

  async listAlerts(status?: string) {
    const alerts = await this.prisma.stockAlert.findMany({
      where: {
        status: status === 'RESOLVED' ? 'RESOLVED' : 'OPEN',
        product: { archivedAt: null },
      },
      include: {
        product: { select: { name: true } },
        variant: { include: variantInclude },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return alerts.map((a) => ({
      id: a.id,
      createdAt: a.createdAt,
      resolvedAt: a.resolvedAt,
      status: a.status,
      stock: a.stock,
      threshold: a.threshold,
      productId: a.productId,
      variantId: a.variantId,
      name: a.product.name,
      variantLabel: labelOf(a.variant),
    }));
  }

  async resolveAlert(id: string) {
    const alert = await this.prisma.stockAlert.findUnique({ where: { id } });
    if (!alert) throw new NotFoundException('Alert not found.');
    await this.prisma.stockAlert.update({
      where: { id },
      data: { status: 'RESOLVED', resolvedAt: new Date() },
    });
    return { message: 'Alert dismissed.' };
  }

  async openAlertCount() {
    return this.prisma.stockAlert.count({
      where: { status: 'OPEN', product: { archivedAt: null } },
    });
  }

  async listReservations() {
    const reservations = await this.prisma.stockReservation.findMany({
      where: this.activeReservationWhere(),
      include: {
        order: { select: { orderNumber: true, paymentMethod: true } },
        product: { select: { name: true } },
        variant: { include: variantInclude },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return reservations.map((r) => ({
      id: r.id,
      quantity: r.quantity,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
      orderNumber: r.order.orderNumber,
      paymentMethod: r.order.paymentMethod,
      name: r.product.name,
      variantLabel: labelOf(r.variant),
    }));
  }
}
