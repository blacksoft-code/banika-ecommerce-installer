import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BlogService } from './blog.service';
import {
  CreateBlogCategoryDto,
  CreateBlogPostDto,
  UpdateBlogCategoryDto,
  UpdateBlogPostDto,
} from './dto/blog.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators';

type AuthRequest = { user: { userId: string } };

@ApiTags('Blog (admin)')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('blog/admin')
export class BlogAdminController {
  constructor(private readonly blog: BlogService) {}

  // ---------- Posts ----------
  @Get('posts')
  listPosts() {
    return this.blog.listAdmin();
  }

  @Get('posts/:id')
  getPost(@Param('id') id: string) {
    return this.blog.getAdmin(id);
  }

  @Post('posts')
  createPost(@Req() req: AuthRequest, @Body() dto: CreateBlogPostDto) {
    return this.blog.createPost(dto, req.user.userId);
  }

  @Patch('posts/:id')
  updatePost(@Param('id') id: string, @Body() dto: UpdateBlogPostDto) {
    return this.blog.updatePost(id, dto);
  }

  @Delete('posts/:id')
  deletePost(@Param('id') id: string) {
    return this.blog.deletePost(id);
  }

  // ---------- Categories ----------
  @Get('categories')
  listCategories() {
    return this.blog.listCategoriesAdmin();
  }

  @Post('categories')
  createCategory(@Body() dto: CreateBlogCategoryDto) {
    return this.blog.createCategory(dto);
  }

  @Patch('categories/:id')
  updateCategory(@Param('id') id: string, @Body() dto: UpdateBlogCategoryDto) {
    return this.blog.updateCategory(id, dto);
  }

  @Delete('categories/:id')
  deleteCategory(@Param('id') id: string) {
    return this.blog.deleteCategory(id);
  }

  // ---------- Tags ----------
  @Get('tags')
  listTags() {
    return this.blog.listTagsAdmin();
  }

  @Delete('tags/:id')
  deleteTag(@Param('id') id: string) {
    return this.blog.deleteTag(id);
  }
}
