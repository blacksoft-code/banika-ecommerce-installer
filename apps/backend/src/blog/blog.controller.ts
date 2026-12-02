import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BlogService } from './blog.service';

@ApiTags('Blog')
@Controller('blog')
export class BlogController {
  constructor(private readonly blog: BlogService) {}

  @Get('posts')
  list(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('category') category?: string,
    @Query('tag') tag?: string,
    @Query('search') search?: string,
  ) {
    return this.blog.listPublic({ page, limit, category, tag, search });
  }

  @Get('posts/slug/:slug')
  getBySlug(@Param('slug') slug: string) {
    return this.blog.getPublicBySlug(slug);
  }

  @Get('categories')
  categories() {
    return this.blog.publicCategories();
  }

  @Get('tags')
  tags() {
    return this.blog.publicTags();
  }
}
