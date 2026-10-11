import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { DownloadsService } from './downloads.service';

@ApiTags('Downloads')
@Controller('downloads')
export class DownloadsController {
  constructor(private readonly downloadsService: DownloadsService) {}

  // token নিজেই অনুমান-অযোগ্য (UUID), তাই আলাদা login লাগে না — ইমেইল লিংকেও কাজ করবে
  @Get(':token')
  async download(@Param('token') token: string, @Res() res: Response) {
    const { filePath, downloadName } = await this.downloadsService.resolve(token);
    res.download(filePath, downloadName);
  }
}