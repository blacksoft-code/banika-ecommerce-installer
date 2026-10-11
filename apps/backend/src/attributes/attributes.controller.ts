import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AttributesService } from './attributes.service';
import {
  AttributeValueInputDto,
  CreateAttributeDto,
  RenameAttributeDto,
  UpdateAttributeValueDto,
} from './dto/attribute.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators';

@ApiTags('Attributes')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@Controller('attributes')
export class AttributesController {
  constructor(private readonly attributesService: AttributesService) {}

  @Get()
  findAll() {
    return this.attributesService.findAll();
  }

  @Post()
  create(@Body() dto: CreateAttributeDto) {
    return this.attributesService.create(dto);
  }

  @Patch('values/:valueId')
  updateValue(@Param('valueId') valueId: string, @Body() dto: UpdateAttributeValueDto) {
    return this.attributesService.updateValue(valueId, dto);
  }

  @Delete('values/:valueId')
  removeValue(@Param('valueId') valueId: string) {
    return this.attributesService.removeValue(valueId);
  }

  @Post(':id/values')
  addValue(@Param('id') id: string, @Body() dto: AttributeValueInputDto) {
    return this.attributesService.addValue(id, dto);
  }

  @Patch(':id')
  rename(@Param('id') id: string, @Body() dto: RenameAttributeDto) {
    return this.attributesService.rename(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.attributesService.remove(id);
  }
}