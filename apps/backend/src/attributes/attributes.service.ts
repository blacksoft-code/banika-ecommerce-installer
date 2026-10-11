import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  AttributeValueInputDto,
  CreateAttributeDto,
  RenameAttributeDto,
  UpdateAttributeValueDto,
} from './dto/attribute.dto';

@Injectable()
export class AttributesService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.attribute.findMany({
      orderBy: { name: 'asc' },
      include: { values: { orderBy: { value: 'asc' } } },
    });
  }

  async create(dto: CreateAttributeDto) {
    const existing = await this.prisma.attribute.findUnique({ where: { name: dto.name } });
    if (existing) throw new ConflictException('An attribute with this name already exists.');

    const seen = new Set<string>();
    const values = (dto.values ?? []).filter((v) => {
      const key = v.value.trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return this.prisma.attribute.create({
      data: {
        name: dto.name,
        values: {
          create: values.map((v) => ({
            value: v.value.trim(),
            colorHex: v.colorHex ?? null,
          })),
        },
      },
      include: { values: true },
    });
  }

  private async findAttribute(id: string) {
    const attr = await this.prisma.attribute.findUnique({ where: { id } });
    if (!attr) throw new NotFoundException('Attribute not found.');
    return attr;
  }

  async rename(id: string, dto: RenameAttributeDto) {
    await this.findAttribute(id);
    const clash = await this.prisma.attribute.findUnique({ where: { name: dto.name } });
    if (clash && clash.id !== id) {
      throw new ConflictException('An attribute with this name already exists.');
    }
    return this.prisma.attribute.update({ where: { id }, data: { name: dto.name } });
  }

  async remove(id: string) {
    await this.findAttribute(id);
    const used = await this.prisma.variantAttribute.count({
      where: { attributeValue: { attributeId: id } },
    });
    if (used > 0) {
      throw new ConflictException('This attribute is used by product variants and cannot be deleted.');
    }
    await this.prisma.attribute.delete({ where: { id } });
    return { message: 'Attribute deleted.' };
  }

  async addValue(attributeId: string, dto: AttributeValueInputDto) {
    await this.findAttribute(attributeId);
    const value = dto.value.trim();
    const existing = await this.prisma.attributeValue.findUnique({
      where: { attributeId_value: { attributeId, value } },
    });
    if (existing) throw new ConflictException('This value already exists.');
    return this.prisma.attributeValue.create({
      data: { attributeId, value, colorHex: dto.colorHex ?? null },
    });
  }

  async updateValue(valueId: string, dto: UpdateAttributeValueDto) {
    const current = await this.prisma.attributeValue.findUnique({ where: { id: valueId } });
    if (!current) throw new NotFoundException('Value not found.');
    return this.prisma.attributeValue.update({
      where: { id: valueId },
      data: {
        ...(dto.value ? { value: dto.value.trim() } : {}),
        ...(dto.colorHex !== undefined ? { colorHex: dto.colorHex } : {}),
      },
    });
  }

  async removeValue(valueId: string) {
    const current = await this.prisma.attributeValue.findUnique({ where: { id: valueId } });
    if (!current) throw new NotFoundException('Value not found.');
    const used = await this.prisma.variantAttribute.count({ where: { attributeValueId: valueId } });
    if (used > 0) {
      throw new ConflictException('This value is used by product variants and cannot be deleted.');
    }
    await this.prisma.attributeValue.delete({ where: { id: valueId } });
    return { message: 'Value deleted.' };
  }
}