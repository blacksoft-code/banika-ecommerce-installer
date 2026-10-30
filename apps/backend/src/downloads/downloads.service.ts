import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { existsSync } from 'fs';
import { basename, extname, join } from 'path';
import { PrismaService } from '../prisma/prisma.service';

// order এই অবস্থাগুলোতে থাকলে (অথবা isPaid হলে) ডাউনলোড চালু
const ELIGIBLE_STATUSES = ['PROCESSING', 'SHIPPED', 'DELIVERED'];

@Injectable()
export class DownloadsService {
  constructor(private prisma: PrismaService) {}

  async resolve(token: string) {
    const download = await this.prisma.digitalDownload.findUnique({
      where: { token },
      include: { orderItem: { include: { order: true, product: true } } },
    });
    if (!download) {
      throw new NotFoundException('Download link not found.');
    }

    const { order, product } = download.orderItem;

    if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
      throw new ForbiddenException('This order was cancelled or refunded.');
    }
    if (!order.isPaid && !ELIGIBLE_STATUSES.includes(order.status)) {
      throw new ForbiddenException('Your download will be available once the order is confirmed.');
    }
    if (download.expiresAt && download.expiresAt < new Date()) {
      throw new ForbiddenException('This download link has expired.');
    }
    if (product.downloadLimit && download.downloadCount >= product.downloadLimit) {
      throw new ForbiddenException('Download limit reached for this purchase.');
    }
    if (!product.digitalFileUrl) {
      throw new NotFoundException('The file for this product is not available.');
    }

    const filePath = join(process.cwd(), 'private-uploads', basename(product.digitalFileUrl));
    if (!existsSync(filePath)) {
      throw new NotFoundException('The file for this product is not available.');
    }

    await this.prisma.digitalDownload.update({
      where: { id: download.id },
      data: { downloadCount: { increment: 1 } },
    });

    return { filePath, downloadName: `${product.slug}${extname(product.digitalFileUrl)}` };
  }
}
