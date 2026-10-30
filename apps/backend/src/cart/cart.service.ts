import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CouponsService } from '../coupons/coupons.service';
import { InventoryService } from '../inventory/inventory.service';
import { CheckoutDto } from './dto/checkout.dto';

type CartIdentity = { userId?: string; guestToken?: string };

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
export class CartService {
  constructor(
    private prisma: PrismaService,
    private couponsService: CouponsService,
    private inventory: InventoryService,
  ) {}

  private async getOrCreateCart(identity: CartIdentity) {
    if (identity.userId) {
      let cart = await this.prisma.cart.findUnique({ where: { userId: identity.userId } });
      if (!cart) {
        cart = await this.prisma.cart.create({ data: { userId: identity.userId } });
      } else if (cart.status !== 'ACTIVE') {
        cart = await this.prisma.cart.update({
          where: { id: cart.id },
          data: { status: 'ACTIVE' },
        });
      }
      return cart;
    }

    let guestToken = identity.guestToken;
    let cart = guestToken ? await this.prisma.cart.findUnique({ where: { guestToken } }) : null;

    if (!cart) {
      guestToken = randomUUID();
      cart = await this.prisma.cart.create({ data: { guestToken } });
    }
    return cart;
  }

  private touchCart(cartId: string) {
    return this.prisma.cart.update({
      where: { id: cartId },
      data: { lastActivityAt: new Date() },
    });
  }

  // ---------------- Response সাজানো ----------------
  private async formatCart(cartId: string) {
    const cart = await this.prisma.cart.findUnique({
      where: { id: cartId },
      include: {
        items: {
          include: { product: true, variant: { include: variantInclude } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!cart) throw new NotFoundException('Cart not found.');

    const rows = await Promise.all(
      cart.items.map(async (item) => {
        const { product, variant } = item;
        const isDigital = product.type === 'DIGITAL';
        const label = labelOf(variant);

        const unitPrice = variant
          ? (variant.discountPrice ?? variant.price)
          : (product.discountPrice ?? product.price);
        const originalUnit = variant ? variant.price : product.price;

        const unavailable =
          !product.isActive || !!product.archivedAt || (!!variant && !variant.isActive);

        // reservation বাদ দিয়ে আসলে যতটা কেনা যাবে
        const available = isDigital
          ? null
          : unavailable
            ? 0
            : await this.inventory.available(this.prisma, item.productId, item.variantId);

        const priceChanged = item.priceAtAdd !== unitPrice;
        const stockIssue = !isDigital && item.quantity > (available ?? 0);

        return {
          line: unitPrice * item.quantity,
          original: originalUnit * item.quantity,
          view: {
            id: item.id,
            productId: item.productId,
            variantId: item.variantId,
            variantLabel: label,
            name: label ? `${product.name} (${label})` : product.name,
            image: variant?.image ?? product.images[0] ?? null,
            unitPrice,
            priceAtAdd: item.priceAtAdd,
            priceChanged,
            quantity: item.quantity,
            lineTotal: unitPrice * item.quantity,
            availableStock: available,
            stockIssue,
          },
        };
      }),
    );

    const items = rows.map((r) => r.view);
    const subtotal = rows.reduce((sum, r) => sum + r.line, 0);
    const originalTotal = rows.reduce((sum, r) => sum + r.original, 0);
    const hasPriceChange = items.some((i) => i.priceChanged);
    const hasStockIssue = items.some((i) => i.stockIssue);

    const productDiscount = Math.max(0, originalTotal - subtotal);

    let couponDiscount = 0;
    let freeShipping = false;
    let couponMessage: string | undefined;
    let appliedCouponCode: string | null = cart.couponCode;

    if (cart.couponCode) {
      try {
        const result = await this.couponsService.validateAndCompute(cart.couponCode, subtotal);
        couponDiscount = result.discount;
        freeShipping = result.freeShipping;
      } catch (err) {
        await this.prisma.cart.update({ where: { id: cart.id }, data: { couponCode: null } });
        appliedCouponCode = null;
        couponMessage =
          err instanceof BadRequestException
            ? err.message
            : 'Coupon is no longer valid and was removed.';
      }
    }

    const shippingFee = 0;
    const tax = 0;
    const discount = productDiscount + couponDiscount;
    const total = Math.max(0, subtotal - couponDiscount + shippingFee + tax);

    return {
      cartId: cart.id,
      status: cart.status,
      guestToken: cart.guestToken ?? undefined,
      couponCode: appliedCouponCode,
      couponMessage,
      items,
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
      pricing: {
        originalTotal,
        subtotal,
        productDiscount,
        couponDiscount,
        discount,
        shippingFee,
        tax,
        total,
        youSave: discount,
      },
      flags: { hasPriceChange, hasStockIssue, freeShipping },
    };
  }

  async getCart(identity: CartIdentity) {
    const cart = await this.getOrCreateCart(identity);
    await this.touchCart(cart.id);
    return this.formatCart(cart.id);
  }

  // ---------------- ADD item ----------------
  async addItem(identity: CartIdentity, productId: string, quantity: number, variantId?: string) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product || !product.isActive || product.archivedAt) {
      throw new NotFoundException('Product not found.');
    }
    if (product.type === 'EXTERNAL') {
      throw new BadRequestException(
        'This product is sold on an external site and cannot be added to the cart.',
      );
    }

    let variant: { id: string; price: number; discountPrice: number | null } | null = null;

    if (product.type === 'VARIABLE') {
      if (!variantId) throw new BadRequestException('Please choose an option.');
      variant = await this.prisma.productVariant.findFirst({
        where: { id: variantId, productId, isActive: true },
      });
      if (!variant) throw new NotFoundException('This option is not available.');
    } else if (variantId) {
      throw new BadRequestException('This product has no options.');
    }

    const isDigital = product.type === 'DIGITAL';
    const unitPrice = variant
      ? (variant.discountPrice ?? variant.price)
      : (product.discountPrice ?? product.price);
    const variantKey = variant?.id ?? '';

    const cart = await this.getOrCreateCart(identity);

    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_productId_variantKey: { cartId: cart.id, productId, variantKey } },
    });

    const desired = isDigital ? 1 : (existing?.quantity ?? 0) + quantity;

    if (!isDigital) {
      const available = await this.inventory.available(this.prisma, productId, variant?.id ?? null);
      if (desired > available) {
        throw new BadRequestException(
          `Only ${available} unit(s) of "${product.name}" available.`,
        );
      }
    }

    if (existing) {
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: desired, priceAtAdd: unitPrice },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId: cart.id,
          productId,
          variantId: variant?.id ?? null,
          variantKey,
          quantity: desired,
          priceAtAdd: unitPrice,
        },
      });
    }

    await this.touchCart(cart.id);
    return this.formatCart(cart.id);
  }

  // ---------------- UPDATE quantity (cart-item id দিয়ে) ----------------
  async updateItem(identity: CartIdentity, itemId: string, quantity: number) {
    const cart = await this.getOrCreateCart(identity);

    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cartId: cart.id },
      include: { product: true },
    });
    if (!item) throw new NotFoundException('Item not found in cart.');

    if (item.product.type === 'DIGITAL') {
      if (quantity > 1) {
        throw new BadRequestException('Digital products can only be bought once per order.');
      }
    } else {
      const available = await this.inventory.available(this.prisma, item.productId, item.variantId);
      if (quantity > available) {
        throw new BadRequestException(
          `Only ${available} unit(s) of "${item.product.name}" available.`,
        );
      }
    }

    await this.prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
    await this.touchCart(cart.id);
    return this.formatCart(cart.id);
  }

  // ---------------- REMOVE item ----------------
  async removeItem(identity: CartIdentity, itemId: string) {
    const cart = await this.getOrCreateCart(identity);

    const item = await this.prisma.cartItem.findFirst({ where: { id: itemId, cartId: cart.id } });
    if (!item) throw new NotFoundException('Item not found in cart.');

    await this.prisma.cartItem.delete({ where: { id: item.id } });
    await this.touchCart(cart.id);
    return this.formatCart(cart.id);
  }

  async clearCart(identity: CartIdentity) {
    const cart = await this.getOrCreateCart(identity);
    await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    await this.touchCart(cart.id);
    return this.formatCart(cart.id);
  }

  // ---------------- Coupon ----------------
  async applyCoupon(identity: CartIdentity, code: string) {
    const cart = await this.getOrCreateCart(identity);
    const subtotal = await this.calculateSubtotal(cart.id);

    const { coupon } = await this.couponsService.validateAndCompute(code, subtotal);

    if (identity.userId && coupon.perUserLimit) {
      const usedCount = await this.prisma.order.count({
        where: {
          userId: identity.userId,
          couponCode: coupon.code,
          status: { notIn: ['CANCELLED', 'REFUNDED'] },
        },
      });
      if (usedCount >= coupon.perUserLimit) {
        throw new BadRequestException(
          'You have already used this coupon the maximum number of times.',
        );
      }
    }

    await this.prisma.cart.update({
      where: { id: cart.id },
      data: { couponCode: code.toUpperCase() },
    });

    await this.touchCart(cart.id);
    return this.formatCart(cart.id);
  }

  async removeCoupon(identity: CartIdentity) {
    const cart = await this.getOrCreateCart(identity);
    await this.prisma.cart.update({ where: { id: cart.id }, data: { couponCode: null } });
    await this.touchCart(cart.id);
    return this.formatCart(cart.id);
  }

  private async calculateSubtotal(cartId: string) {
    const items = await this.prisma.cartItem.findMany({
      where: { cartId },
      include: { product: true, variant: true },
    });
    return items.reduce((sum, item) => {
      const price = item.variant
        ? (item.variant.discountPrice ?? item.variant.price)
        : (item.product.discountPrice ?? item.product.price);
      return sum + price * item.quantity;
    }, 0);
  }

  // ---------------- MERGE guest cart → user cart ----------------
  async mergeGuestCart(userId: string, guestToken: string) {
    const guestCart = await this.prisma.cart.findUnique({
      where: { guestToken },
      include: { items: { include: { product: true } } },
    });
    if (!guestCart) {
      return this.getCart({ userId });
    }

    const userCart = await this.getOrCreateCart({ userId });

    for (const item of guestCart.items) {
      const existing = await this.prisma.cartItem.findUnique({
        where: {
          cartId_productId_variantKey: {
            cartId: userCart.id,
            productId: item.productId,
            variantKey: item.variantKey,
          },
        },
      });

      if (existing) {
        if (item.product.type !== 'DIGITAL') {
          await this.prisma.cartItem.update({
            where: { id: existing.id },
            data: { quantity: existing.quantity + item.quantity },
          });
        }
      } else {
        await this.prisma.cartItem.create({
          data: {
            cartId: userCart.id,
            productId: item.productId,
            variantId: item.variantId,
            variantKey: item.variantKey,
            quantity: item.quantity,
            priceAtAdd: item.priceAtAdd,
          },
        });
      }
    }

    if (guestCart.couponCode && !userCart.couponCode) {
      await this.prisma.cart.update({
        where: { id: userCart.id },
        data: { couponCode: guestCart.couponCode },
      });
    }

    await this.prisma.cart.delete({ where: { id: guestCart.id } });
    await this.touchCart(userCart.id);
    return this.formatCart(userCart.id);
  }

  // ---------------- CHECKOUT (Cart → Order) ----------------
  private generateOrderNumber() {
    const time = Date.now().toString(36).toUpperCase();
    const rand = Math.random().toString(36).substring(2, 5).toUpperCase();
    return `ORD-${time}${rand}`;
  }

  async checkout(userId: string, dto: CheckoutDto) {
    const cart = await this.getOrCreateCart({ userId });

    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.cart.updateMany({
          where: { id: cart.id, status: 'ACTIVE' },
          data: { status: 'CONVERTED' },
        });
        if (locked.count === 0) {
          throw new BadRequestException('This cart is already being checked out or has no items.');
        }

        const items = await tx.cartItem.findMany({
          where: { cartId: cart.id },
          include: { product: true, variant: { include: variantInclude } },
        });

        if (items.length === 0) {
          throw new BadRequestException('Your cart is empty.');
        }

        const settings = await this.inventory.getSettings(tx);
        const mode = settings.stockDeductionMode;

        // ---- যাচাই + দাম হিসাব (stock এখনো ছোঁয়া হয়নি) ----
        let subtotal = 0;
        const orderItems: {
          productId: string;
          variantId: string | null;
          variantLabel: string | null;
          quantity: number;
          price: number;
        }[] = [];

        for (const item of items) {
          const { product, variant } = item;

          if (product.type === 'EXTERNAL') {
            throw new BadRequestException(`"${product.name}" is sold on an external site.`);
          }
          if (!product.isActive || product.archivedAt) {
            throw new BadRequestException(`"${product.name}" is no longer available.`);
          }
          if (product.type === 'VARIABLE' && (!variant || !variant.isActive)) {
            throw new BadRequestException(
              `The selected option of "${product.name}" is no longer available.`,
            );
          }

          const unitPrice = variant
            ? (variant.discountPrice ?? variant.price)
            : (product.discountPrice ?? product.price);
          subtotal += unitPrice * item.quantity;

          orderItems.push({
            productId: item.productId,
            variantId: item.variantId,
            variantLabel: labelOf(variant),
            quantity: item.quantity,
            price: unitPrice,
          });
        }

        // ---- Coupon (checkout-এর সময় আবার যাচাই) ----
        let couponDiscount = 0;
        let appliedCoupon: { id: string } | null = null;
        let usedCouponCode: string | undefined;

        if (cart.couponCode) {
          const coupon = await tx.coupon.findUnique({ where: { code: cart.couponCode } });
          const now = new Date();

          let perUserOk = true;
          if (coupon?.perUserLimit) {
            const usedCount = await tx.order.count({
              where: {
                userId,
                couponCode: coupon.code,
                status: { notIn: ['CANCELLED', 'REFUNDED'] },
              },
            });
            perUserOk = usedCount < coupon.perUserLimit;
          }

          const valid =
            coupon &&
            coupon.isActive &&
            perUserOk &&
            (!coupon.startsAt || coupon.startsAt <= now) &&
            (!coupon.expiresAt || coupon.expiresAt >= now) &&
            (!coupon.usageLimit || coupon.usedCount < coupon.usageLimit) &&
            (!coupon.minOrderAmount || subtotal >= coupon.minOrderAmount);

          if (valid && coupon) {
            if (coupon.type === 'PERCENTAGE') {
              couponDiscount = (subtotal * coupon.value) / 100;
              if (coupon.maxDiscount) {
                couponDiscount = Math.min(couponDiscount, coupon.maxDiscount);
              }
            } else if (coupon.type === 'FIXED') {
              couponDiscount = Math.min(coupon.value, subtotal);
            }
            appliedCoupon = { id: coupon.id };
            usedCouponCode = coupon.code;
          }
        }

        // ---- Shipping: সব item digital হলে শিপিং লাগে না ----
        const needsShipping = items.some((i) => i.product.type !== 'DIGITAL');
        let shippingFee = 0;
        let shippingMethodName: string | undefined;

        if (needsShipping && dto.shippingMethodId) {
          const method = await tx.shippingMethod.findUnique({
            where: { id: dto.shippingMethodId },
          });
          if (method && method.isActive) {
            shippingFee = method.rate;
            shippingMethodName = method.name;
          }
        }

        const totalAmount = Math.max(0, subtotal - couponDiscount) + shippingFee;

        // ---- Reservation-এর মেয়াদ: শুধু online payment-এর order-এর জন্য ----
        const online = !!dto.paymentMethod && dto.paymentMethod !== 'COD';
        const expiresAt =
          mode === 'PAYMENT' && online && settings.reservationTimeoutMinutes > 0
            ? new Date(Date.now() + settings.reservationTimeoutMinutes * 60_000)
            : null;

        const order = await tx.order.create({
          data: {
            orderNumber: this.generateOrderNumber(),
            userId,
            totalAmount,
            shippingFee,
            shippingMethodName,
            couponCode: usedCouponCode,
            shippingAddress: dto.shippingAddress,
            shippingPhone: dto.shippingPhone,
            paymentMethod: dto.paymentMethod,
            stockDeducted: mode === 'CHECKOUT',
            items: { create: orderItems },
          },
          include: { items: { include: { product: true } } },
        });

        // ---- Stock: deduct (CHECKOUT mode) অথবা reserve (PAYMENT mode) ----
        for (const item of items) {
          if (item.product.type !== 'SIMPLE' && item.product.type !== 'VARIABLE') continue;
          await this.inventory.claim(tx, {
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
            orderId: order.id,
            label: item.product.name,
            mode,
            expiresAt,
          });
        }

        // Digital product-এর জন্য download token
        for (const oi of order.items) {
          if (oi.product.type === 'DIGITAL') {
            await tx.digitalDownload.create({ data: { orderItemId: oi.id } });
          }
        }

        if (appliedCoupon) {
          await tx.coupon.update({
            where: { id: appliedCoupon.id },
            data: { usedCount: { increment: 1 } },
          });
        }

        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        await tx.cart.update({ where: { id: cart.id }, data: { couponCode: null } });

        return order;
      },
      { timeout: 20000 },
    );
  }
}
