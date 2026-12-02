import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateBlogCategoryDto,
  CreateBlogPostDto,
  UpdateBlogCategoryDto,
  UpdateBlogPostDto,
} from './dto/blog.dto';
import { readingMinutes, sanitizeBlocks, slugify } from './blog-blocks';

const cardSelect = {
  id: true,
  title: true,
  slug: true,
  excerpt: true,
  coverImage: true,
  publishedAt: true,
  readingMinutes: true,
  category: { select: { name: true, slug: true } },
  tags: { select: { name: true, slug: true } },
  author: { select: { name: true } },
} satisfies Prisma.BlogPostSelect;

type ListQuery = {
  page?: string;
  limit?: string;
  category?: string;
  tag?: string;
  search?: string;
};

@Injectable()
export class BlogService {
  constructor(private prisma: PrismaService) {}

  // শুধু প্রকাশিত এবং প্রকাশের সময় পেরিয়েছে এমন post (ভবিষ্যতের তারিখ = scheduled, এখনো দেখা যাবে না)
  private publicWhere(): Prisma.BlogPostWhereInput {
    return { status: 'PUBLISHED', publishedAt: { lte: new Date() } };
  }

  // ---------------- Public ----------------
  async listPublic(q: ListQuery) {
    const page = Math.max(1, parseInt(q.page ?? '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(q.limit ?? '9', 10) || 9));
    const search = q.search?.trim();

    const where: Prisma.BlogPostWhereInput = {
      ...this.publicWhere(),
      ...(q.category ? { category: { slug: q.category } } : {}),
      ...(q.tag ? { tags: { some: { slug: q.tag } } } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { excerpt: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.blogPost.findMany({
        where,
        select: cardSelect,
        orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.blogPost.count({ where }),
    ]);

    return { items, total, page, pageSize: limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }

  async getPublicBySlug(slug: string) {
    const post = await this.prisma.blogPost.findFirst({
      where: { slug, ...this.publicWhere() },
      select: {
        ...cardSelect,
        content: true,
        layout: true,
        metaTitle: true,
        metaDescription: true,
        categoryId: true,
      },
    });
    if (!post) throw new NotFoundException('Post not found.');

    const related = await this.prisma.blogPost.findMany({
      where: {
        ...this.publicWhere(),
        id: { not: post.id },
        ...(post.categoryId ? { categoryId: post.categoryId } : {}),
      },
      select: cardSelect,
      orderBy: { publishedAt: 'desc' },
      take: 3,
    });

    const { categoryId, ...rest } = post;
    void categoryId;
    return { ...rest, related };
  }

  async publicCategories() {
    const cats = await this.prisma.blogCategory.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { posts: { where: this.publicWhere() } } } },
    });
    return cats
      .map((c) => ({ id: c.id, name: c.name, slug: c.slug, count: c._count.posts }))
      .filter((c) => c.count > 0);
  }

  async publicTags() {
    const tags = await this.prisma.blogTag.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { posts: { where: this.publicWhere() } } } },
    });
    return tags
      .map((t) => ({ id: t.id, name: t.name, slug: t.slug, count: t._count.posts }))
      .filter((t) => t.count > 0);
  }

  // ---------------- Helpers ----------------
  private async assertSlugFree(slug: string, excludeId?: string) {
    const existing = await this.prisma.blogPost.findUnique({ where: { slug } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('A post with this slug already exists.');
    }
  }

  private async assertCategory(id: string) {
    const cat = await this.prisma.blogCategory.findUnique({ where: { id } });
    if (!cat) throw new BadRequestException('Selected category does not exist.');
  }

  private tagInputs(names: string[]) {
    const seen = new Map<string, string>();
    for (const raw of names) {
      const name = raw.trim();
      const slug = slugify(name);
      if (name && slug && !seen.has(slug)) seen.set(slug, name);
    }
    return [...seen].map(([slug, name]) => ({ where: { slug }, create: { name, slug } }));
  }

  // ---------------- Admin: posts ----------------
  listAdmin() {
    return this.prisma.blogPost.findMany({
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        publishedAt: true,
        updatedAt: true,
        category: { select: { name: true } },
        author: { select: { name: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async getAdmin(id: string) {
    const post = await this.prisma.blogPost.findUnique({
      where: { id },
      include: { tags: true },
    });
    if (!post) throw new NotFoundException('Post not found.');
    return { ...post, tags: post.tags.map((t) => t.name) };
  }

  async createPost(dto: CreateBlogPostDto, authorId: string) {
    const slug = slugify(dto.slug);
    if (!slug) throw new BadRequestException('Slug is required.');
    await this.assertSlugFree(slug);
    if (dto.categoryId) await this.assertCategory(dto.categoryId);

    const blocks = sanitizeBlocks(dto.content ?? []);
    const status = dto.status ?? 'DRAFT';

    const data: Prisma.BlogPostCreateInput = {
      title: dto.title.trim(),
      slug,
      excerpt: dto.excerpt?.trim() || null,
      coverImage: dto.coverImage || null,
      content: blocks as unknown as Prisma.InputJsonValue,
      status,
      layout: dto.layout ?? 'STANDARD',
      publishedAt:
        status === 'PUBLISHED' ? (dto.publishedAt ? new Date(dto.publishedAt) : new Date()) : null,
      metaTitle: dto.metaTitle?.trim() || null,
      metaDescription: dto.metaDescription?.trim() || null,
      readingMinutes: readingMinutes(blocks),
      author: { connect: { id: authorId } },
      ...(dto.categoryId ? { category: { connect: { id: dto.categoryId } } } : {}),
      ...(dto.tags?.length ? { tags: { connectOrCreate: this.tagInputs(dto.tags) } } : {}),
    };

    return this.prisma.blogPost.create({ data });
  }

  async updatePost(id: string, dto: UpdateBlogPostDto) {
    const existing = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Post not found.');

    const data: Prisma.BlogPostUpdateInput = {};

    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.slug !== undefined) {
      const slug = slugify(dto.slug);
      if (!slug) throw new BadRequestException('Slug is required.');
      await this.assertSlugFree(slug, id);
      data.slug = slug;
    }
    if (dto.excerpt !== undefined) data.excerpt = dto.excerpt?.trim() || null;
    if (dto.coverImage !== undefined) data.coverImage = dto.coverImage || null;
    if (dto.metaTitle !== undefined) data.metaTitle = dto.metaTitle?.trim() || null;
    if (dto.metaDescription !== undefined) {
      data.metaDescription = dto.metaDescription?.trim() || null;
    }
    if (dto.layout) data.layout = dto.layout;

    if (dto.content !== undefined) {
      const blocks = sanitizeBlocks(dto.content);
      data.content = blocks as unknown as Prisma.InputJsonValue;
      data.readingMinutes = readingMinutes(blocks);
    }

    if (dto.categoryId !== undefined) {
      if (dto.categoryId) {
        await this.assertCategory(dto.categoryId);
        data.category = { connect: { id: dto.categoryId } };
      } else {
        data.category = { disconnect: true };
      }
    }

    if (dto.status !== undefined || dto.publishedAt !== undefined) {
      const status = dto.status ?? existing.status;
      data.status = status;
      data.publishedAt =
        status === 'PUBLISHED'
          ? dto.publishedAt
            ? new Date(dto.publishedAt)
            : (existing.publishedAt ?? new Date())
          : null;
    }

    if (dto.tags !== undefined) {
      await this.prisma.blogPost.update({ where: { id }, data: { tags: { set: [] } } });
      data.tags = { connectOrCreate: this.tagInputs(dto.tags) };
    }

    return this.prisma.blogPost.update({ where: { id }, data });
  }

  async deletePost(id: string) {
    const existing = await this.prisma.blogPost.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Post not found.');
    await this.prisma.blogPost.delete({ where: { id } });
    return { message: 'Post deleted.' };
  }

  // ---------------- Admin: categories ----------------
  listCategoriesAdmin() {
    return this.prisma.blogCategory.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { posts: true } } },
    });
  }

  async createCategory(dto: CreateBlogCategoryDto) {
    const slug = slugify(dto.slug);
    if (!slug) throw new BadRequestException('Slug is required.');
    const existing = await this.prisma.blogCategory.findUnique({ where: { slug } });
    if (existing) throw new ConflictException('A category with this slug already exists.');
    return this.prisma.blogCategory.create({
      data: { name: dto.name.trim(), slug, description: dto.description?.trim() || null },
    });
  }

  async updateCategory(id: string, dto: UpdateBlogCategoryDto) {
    const current = await this.prisma.blogCategory.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Category not found.');

    const data: Prisma.BlogCategoryUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.description !== undefined) data.description = dto.description?.trim() || null;
    if (dto.slug !== undefined) {
      const slug = slugify(dto.slug);
      if (!slug) throw new BadRequestException('Slug is required.');
      const clash = await this.prisma.blogCategory.findUnique({ where: { slug } });
      if (clash && clash.id !== id) {
        throw new ConflictException('A category with this slug already exists.');
      }
      data.slug = slug;
    }
    return this.prisma.blogCategory.update({ where: { id }, data });
  }

  // category মুছলে post গুলো থাকে, শুধু category খালি হয়ে যায়
  async deleteCategory(id: string) {
    const current = await this.prisma.blogCategory.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Category not found.');
    await this.prisma.blogCategory.delete({ where: { id } });
    return { message: 'Category deleted.' };
  }

  // ---------------- Admin: tags ----------------
  listTagsAdmin() {
    return this.prisma.blogTag.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { posts: true } } },
    });
  }

  async deleteTag(id: string) {
    const current = await this.prisma.blogTag.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Tag not found.');
    await this.prisma.blogTag.delete({ where: { id } });
    return { message: 'Tag deleted.' };
  }
}
