import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  StreamableFile,
  Header,
  Inject,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags, ApiConsumes } from '@nestjs/swagger';
import { MAX_UPLOAD_BYTES, ResumeService } from './resume.service';
import { ClerkAuthGuard } from '../../common/guards/clerk-auth.guard';
import { UserRateLimitGuard } from '../../common/guards/user-rate-limit.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { User } from '@jobos/database';

@ApiTags('resume')
@ApiBearerAuth()
@UseGuards(ClerkAuthGuard)
@Controller('resume')
export class ResumeController {
  constructor(@Inject(ResumeService) private service: ResumeService) {}

  @Post('upload')
  @HttpCode(202)
  @ApiConsumes('multipart/form-data')
  @UseGuards(UserRateLimitGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
      defParamCharset: 'utf8',
    }),
  )
  upload(@CurrentUser() user: User, @UploadedFile() file?: Express.Multer.File) {
    return this.service.upload(user.id, file).then((data) => ({ data }));
  }

  @Get('parse-jobs')
  listParseJobs(@CurrentUser() user: User) {
    return this.service.listParseJobs(user.id).then((data) => ({ data }));
  }

  @Get('parse-jobs/:id')
  getParseJob(@CurrentUser() user: User, @Param('id') id: string) {
    return this.service.getParseJob(user.id, id).then((data) => ({ data }));
  }

  @Get('versions')
  listVersions(@CurrentUser() user: User) {
    return this.service.listVersions(user.id).then((data) => ({ data }));
  }

  @Delete('parse-jobs/:id')
  deleteParseJob(@CurrentUser() user: User, @Param('id') id: string) {
    return this.service.deleteParseJob(user.id, id).then((data) => ({ data }));
  }

  @Delete('versions/:id')
  deleteVersion(@CurrentUser() user: User, @Param('id') id: string) {
    return this.service.deleteVersion(user.id, id).then((data) => ({ data }));
  }

  @Post('export')
  exportPdf(@CurrentUser() user: User) {
    return this.service.exportPdf(user.id).then((data) => ({ data }));
  }

  @Get('export/download/:fileName')
  @Header('Content-Type', 'application/pdf')
  async downloadExport(@CurrentUser() user: User, @Param('fileName') fileName: string) {
    const file = await this.service.getExportFile(user.id, fileName);
    return new StreamableFile(file.buffer, {
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }
}
