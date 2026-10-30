import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProductType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { SyncVariantsDto } from './dto/sync-variants.dto';

type ListQuery = {
  category?: string;
  brand?: string;
  search?: string;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  page?: string;
  limit?: string;
};

@Injectable()
export class ProductsService {
  constructor(
    private prisma: PrismaService,
    private inventory: InventoryService,
  ) {}

  // ---------------- Helpers ----------------
  private toNumber(value?: string) {
    if (value === undefined || value === '') return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }

  private async assertUnique(data: { slug?: string; sku?: string | null }, excludeId?: string) {
    if (data.slug) {
      const existing = await this.prisma.product.findUnique({ where: { slug: data.slug } });
      if (existing && existing.id !== excludeId) {
        throw new ConflictException('A product with this slug already exists.');
      }
    }
    if (data.sku) {
      const existing = await this.prisma.product.findUnique({ where: { sku: data.sku } });
      if (existing && existing.id !== excludeId) {
        throw new ConflictException('A product with this SKU already exists.');
      }
    }
  }

  private assertTypeRules(
    type: ProductType | undefined,
    f: { externalUrl?: string | null; digitalFileUrl?: string | null },
  ) {
    if (type === 'EXTERNAL' && !f.externalUrl) {
      throw new BadRequestException('External products need an external URL.');
    }
    if (type === 'DIGITAL' && !f.digitalFileUrl) {
      throw new BadRequestException('Digital products need an uploaded file.');
    }
  }

  // ---------------- Create / Update ----------------
  async create(dto: CreateProductDto) {
    await this.assertUnique({ slug: dto.slug, sku: dto.sku });
    this.assertTypeRules(dto.type, dto);

    const product = await this.prisma.product.create({ data: dto });

    // Simple product-এর শুরুর stock inventory log-এ রাখা
    if (product.type === 'SIMPLE') {
      await this.inventory.recordChange(this.prisma, {
        productId: product.id,
        variantId: null,
        change: product.stock,
        stockAfter: product.stock,
        type: 'ADJUSTMENT',
        reason: 'Initial stock',
      });
    }

    return product;
  }

  async update(id: string, dto: UpdateProductDto) {
    const existing = await this.findOne(id);
    await this.assertUnique({ slug: dto.slug, sku: dto.sku }, id);

    const effectiveType = dto.type ?? existing.type;
    this.assertTypeRules(effectiveType, {
      externalUrl: dto.externalUrl !== undefined ? dto.externalUrl : existing.externalUrl,
      digitalFileUrl:
        dto.digitalFileUrl !== undefined ? dto.digitalFileUrl : existing.digitalFileUrl,
    });

    // stock শুধু SIMPLE product-এ সরাসরি বদলায়; Variable-এ variant থেকে আসে
    const tracksDirectStock = effectiveType === 'SIMPLE';
    const { stock, ...withoutStock } = dto;
    const data = tracksDirectStock ? dto : withoutStock;

    const updated = await this.prisma.product.update({ where: { id }, data });

    if (tracksDirectStock && stock !== undefined && stock !== existing.stock) {
      await this.inventory.recordChange(this.prisma, {
        productId: id,
        variantId: null,
        change: stock - existing.stock,
        stockAfter: stock,
        type: 'ADJUSTMENT',
        reason: 'Edited in product form',
      });
    } else if (tracksDirectStock && dto.lowStockThreshold !== undefined) {
      // threshold বদলালে alert আবার মিলিয়ে নেওয়া
      await this.inventory.recordChange(this.prisma, {
        productId: id,
        variantId: null,
        change: 0,
        stockAfter: updated.stock,
        type: 'ADJUSTMENT',
      });
    }

    return updated;
  }

  // ---------------- Storefront (public) ----------------
  async findAll(q: ListQuery) {
    const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(q.limit ?? '12', 10) || 12));
    const min = this.toNumber(q.minPrice);
    const max = this.toNumber(q.maxPrice);

    const and: Prisma.ProductWhereInput[] = [];

    if (min !== undefined || max !== undefined) {
      const range = {
        ...(min !== undefined ? { gte: min } : {}),
        ...(max !== undefined ? { lte: max } : {}),
      };
      // effective price = discountPrice থাকলে সেটা, না থাকলে price
      and.push({ OR: [{ discountPrice: range }, { discountPrice: null, price: range }] });
    }

    if (q.search) {
      and.push({
        OR: [
          { name: { contains: q.search, mode: 'insensitive' } },
          { description: { contains: q.search, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.ProductWhereInput = {
      isActive: true,
      archivedAt: null,
      ...(q.category ? { category: { slug: q.category } } : {}),
      ...(q.brand ? { brand: { slug: q.brand } } : {}),
      ...(and.length ? { AND: and } : {}),
    };

    const primary: Prisma.ProductOrderByWithRelationInput =
      q.sort === 'price_asc'
        ? { price: 'asc' }
        : q.sort === 'price_desc'
          ? { price: 'desc' }
          : q.sort === 'name_asc'
            ? { name: 'asc' }
            : { createdAt: 'desc' };

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: { category: true, brand: true },
        orderBy: [primary, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      pageSize: limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async findBySlug(slug: string) {
    const product = await this.prisma.product.findUnique({
      where: { slug },
      include: {
        category: true,
        brand: true,
        variants: {
          where: { isActive: true },
          orderBy: { createdAt: 'asc' },
          include: {
            attributes: { include: { attributeValue: { include: { attribute: true } } } },
          },
        },
      },
    });
    if (!product || !product.isActive || product.archivedAt) {
      throw new NotFoundException('Product not found.');
    }

    // reserved stock বাদ দিয়ে "কেনা যাবে এমন" stock দেখানো
    const grouped = await this.prisma.stockReservation.groupBy({
      by: ['variantId'],
      where: { productId: product.id, ...this.inventory.activeReservationWhere() },
      _sum: { quantity: true },
    });
    const reservedFor = (variantId: string | null) =>
      grouped.find((g) => (g.variantId ?? null) === variantId)?._sum.quantity ?? 0;

    return {
      ...product,
      stock: Math.max(0, product.stock - reservedFor(null)),
      variants: product.variants.map((v) => ({
        ...v,
        stock: Math.max(0, v.stock - reservedFor(v.id)),
      })),
    };
  }

  async suggest(query: string) {
    if (!query || query.trim().length < 2) {
      return { products: [], categories: [] };
    }

    const [products, categories] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          isActive: true,
          archivedAt: null,
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { description: { contains: query, mode: 'insensitive' } },
          ],
        },
        select: { id: true, name: true, slug: true, price: true, discountPrice: true, images: true },
        take: 5,
      }),
      this.prisma.category.findMany({
        where: { name: { contains: query, mode: 'insensitive' } },
        select: { id: true, name: true, slug: true },
        take: 3,
      }),
    ]);

    return { products, categories };
  }

  // ---------------- Admin ----------------
  findAllAdmin() {
    return this.prisma.product.findMany({
      include: {
        category: true,
        brand: true,
        variants: { include: { attributes: true }, orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { category: true, brand: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    return product;
  }

  async archive(id: string) {
    await this.findOne(id);
    return this.prisma.product.update({ where: { id }, data: { archivedAt: new Date() } });
  }

  async restore(id: string) {
    await this.findOne(id);
    return this.prisma.product.update({ where: { id }, data: { archivedAt: null } });
  }

  async remove(id: string) {
    await this.findOne(id);

    const orderCount = await this.prisma.orderItem.count({ where: { productId: id } });
    if (orderCount > 0) {
      throw new ConflictException(
        'This product has existing orders and cannot be deleted. Archive it instead.',
      );
    }

    // কারও cart/wishlist-এ থাকলে সেগুলো আগে সরিয়ে তারপর delete
    await this.prisma.$transaction([
      this.prisma.cartItem.deleteMany({ where: { productId: id } }),
      this.prisma.wishlistItem.deleteMany({ where: { productId: id } }),
      this.prisma.product.delete({ where: { id } }),
    ]);

    return { message: 'Product deleted.' };
  }

  // ---------------- Variants ----------------
  findVariants(productId: string) {
    return this.prisma.productVariant.findMany({
      where: { productId },
      include: { attributes: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async syncVariants(productId: string, dto: SyncVariantsDto) {
    const product = await this.findOne(productId);
    if (product.type !== 'VARIABLE') {
      throw new BadRequestException('Only variable products can have variants.');
    }

    // একই option-combination দুইবার থাকতে পারবে না
    const keys = new Set<string>();
    for (const v of dto.variants) {
      const key = [...v.attributeValueIds].sort().join('|');
      if (keys.has(key)) {
        throw new BadRequestException('Two variants have the same combination of options.');
      }
      keys.add(key);
    }

    const skus = dto.variants.map((v) => v.sku).filter((s): s is string => !!s);
    if (new Set(skus).size !== skus.length) {
      throw new BadRequestException('Duplicate SKU found in variants.');
    }

    const allValueIds = [...new Set(dto.variants.flatMap((v) => v.attributeValueIds))];
    const foundValues = await this.prisma.attributeValue.count({
      where: { id: { in: allValueIds } },
    });
    if (foundValues !== allValueIds.length) {
      throw new BadRequestException('One or more selected options no longer exist.');
    }

    for (const v of dto.variants) {
      if (!v.sku) continue;
      const clash = await this.prisma.productVariant.findUnique({ where: { sku: v.sku } });
      if (clash && clash.id !== v.id) {
        throw new ConflictException(`SKU "${v.sku}" is already used by another variant.`);
      }
    }

    await this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.productVariant.findMany({ where: { productId } });
        const incomingIds = new Set(dto.variants.filter((v) => v.id).map((v) => v.id as string));

        // তালিকা থেকে বাদ পড়া variant: order থাকলে disable, না থাকলে delete
        for (const old of existing) {
          if (incomingIds.has(old.id)) continue;
          await tx.cartItem.deleteMany({ where: { variantId: old.id } });
          await tx.stockAlert.updateMany({
            where: { variantId: old.id, status: 'OPEN' },
            data: { status: 'RESOLVED', resolvedAt: new Date() },
          });
          const used = await tx.orderItem.count({ where: { variantId: old.id } });
          if (used > 0) {
            await tx.productVariant.update({ where: { id: old.id }, data: { isActive: false } });
          } else {
            await tx.productVariant.delete({ where: { id: old.id } });
          }
        }

        for (const v of dto.variants) {
          const data = {
            sku: v.sku ?? null,
            price: v.price,
            discountPrice: v.discountPrice ?? null,
            stock: v.stock,
            image: v.image ?? null,
            isActive: v.isActive ?? true,
          };

          if (v.id) {
            const before = existing.find((e) => e.id === v.id);
            if (!before) {
              throw new BadRequestException('A variant does not belong to this product.');
            }
            await tx.productVariant.update({ where: { id: v.id }, data });
            await tx.variantAttribute.deleteMany({ where: { variantId: v.id } });
            await tx.variantAttribute.createMany({
              data: v.attributeValueIds.map((attributeValueId) => ({
                variantId: v.id as string,
                attributeValueId,
              })),
            });

            if (data.isActive) {
              await this.inventory.recordChange(tx, {
                productId,
                variantId: v.id,
                change: v.stock - before.stock,
                stockAfter: v.stock,
                type: 'ADJUSTMENT',
                reason: 'Edited in product form',
              });
            }
          } else {
            const created = await tx.productVariant.create({
              data: {
                ...data,
                productId,
                attributes: {
                  create: v.attributeValueIds.map((attributeValueId) => ({ attributeValueId })),
                },
              },
            });

            if (created.isActive) {
              await this.inventory.recordChange(tx, {
                productId,
                variantId: created.id,
                change: created.stock,
                stockAfter: created.stock,
                type: 'ADJUSTMENT',
                reason: 'Initial stock',
              });
            }
          }
        }

        // Product-এর দাম ও stock variant থেকে হিসাব করে বসানো
        const active = await tx.productVariant.findMany({ where: { productId, isActive: true } });
        if (active.length > 0) {
          await tx.product.update({
            where: { id: productId },
            data: {
              price: Math.min(...active.map((a) => a.discountPrice ?? a.price)),
              discountPrice: null,
              stock: active.reduce((sum, a) => sum + a.stock, 0),
            },
          });
        } else {
          await tx.product.update({ where: { id: productId }, data: { stock: 0 } });
        }
      },
      { timeout: 20000 },
    );

    return this.findVariants(productId);
  }
}
