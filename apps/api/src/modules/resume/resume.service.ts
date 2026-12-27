import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ParseJobStatus } from '@jobos/database';
import { QUEUE_NAMES } from '@jobos/shared';
import { resolveUploadFilePath } from '@jobos/shared/paths';
import type { CareerLibrary } from '@jobos/types';
import { unlink } from 'fs/promises';
import { CareerLibraryService } from '../career-library/career-library.service';
import { UsersRepository } from '../users/users.repository';
import { ResumeRepository } from './resume.repository';
import { generateResumePdf } from './pdf-generator';
import { extractPdfText } from './pdf-text';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const QUEUE_TIMEOUT_MS = 8_000;

@Injectable()
export class ResumeService {
  private readonly logger = new Logger(ResumeService.name);

  constructor(
    @Inject(ResumeRepository) private repository: ResumeRepository,
    @Inject(CareerLibraryService) private careerService: CareerLibraryService,
    @Inject(UsersRepository) private usersRepository: UsersRepository,
    @InjectQueue(QUEUE_NAMES.RESUME_PARSE) private parseQueue: Queue,
  ) {}

  /**
   * Extracts the text here and hands it over through the database, because the worker may run
   * on another machine than the API. The PDF itself is never written to disk.
   */
  async upload(userId: string, file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }
    // The declared MIME type is chosen by the client; the signature is not.
    const header = file.buffer.subarray(0, 1024).toString('latin1');
    if (file.mimetype !== 'application/pdf' || !header.includes('%PDF-')) {
      throw new BadRequestException('Only PDF files are allowed.');
    }

    const extractedText = await extractPdfText(file.buffer);
    const job = await this.repository.createParseJob({
      userId,
      fileName: file.originalname.slice(0, 255),
      fileSize: file.size,
      extractedText,
    });

    try {
      await this.enqueue(job.id, userId);
    } catch (error) {
      this.logger.error(`Could not queue parse job ${job.id}: ${String(error)}`);
      await this.repository.updateParseJob(job.id, {
        status: ParseJobStatus.Failed,
        error: 'The processing queue was unavailable. Please upload the file again.',
      });
      throw new ServiceUnavailableException(
        'Resume processing is temporarily unavailable. Please try again shortly.',
      );
    }

    return job;
  }

  async getParseJob(userId: string, id: string) {
    const job = await this.repository.findParseJob(userId, id);
    if (!job) throw new NotFoundException('Parse job not found');
    return job;
  }

  listParseJobs(userId: string) {
    return this.repository.listParseJobs(userId);
  }

  listVersions(userId: string) {
    return this.repository.listVersions(userId);
  }

  async deleteParseJob(userId: string, id: string) {
    const filePath = await this.repository.findParseJobFile(userId, id);
    if (filePath === null) throw new NotFoundException('Parse job not found');

    if (filePath) {
      // Uploads made by older versions left a file behind.
      try {
        await unlink(resolveUploadFilePath(filePath));
      } catch {
        // already gone
      }
    }

    await this.repository.deleteParseJob(userId, id);
    return { id };
  }

  async deleteVersion(userId: string, id: string) {
    const { count } = await this.repository.deleteVersion(userId, id);
    if (count === 0) throw new NotFoundException('Resume version not found');
    return { id };
  }

  async exportPdf(userId: string) {
    const career = await this.careerService.getAll(userId);

    const hasContent =
      career.experiences.length > 0 || career.skills.length > 0 || career.projects.length > 0;
    if (!hasContent) {
      throw new BadRequestException('Career Library is empty. Add content before exporting.');
    }

    const fileName = `resume-${Date.now()}.pdf`;
    const version = await this.repository.createVersion(userId, {
      name: fileName,
      snapshot: career as unknown as Record<string, unknown>,
    });

    return {
      id: version.id,
      fileName,
      downloadPath: `/api/v1/resume/export/download/${fileName}`,
    };
  }

  /** Renders the saved snapshot on demand, so any API instance can serve any export. */
  async getExportFile(userId: string, fileName: string) {
    const [version, user] = await Promise.all([
      this.repository.findVersionByName(userId, fileName),
      this.usersRepository.findById(userId),
    ]);
    if (!version) throw new NotFoundException('Export not found');

    const buffer = await generateResumePdf(
      version.snapshot as unknown as CareerLibrary,
      user?.name,
    );
    return { buffer, fileName: version.name.replace(/[^\w.-]/g, '_') };
  }

  /** BullMQ waits forever for a Redis that is down; fail the request instead. */
  private async enqueue(jobId: string, userId: string) {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Queue timed out')), QUEUE_TIMEOUT_MS);
    });
    const add = this.parseQueue.add(
      'parse',
      { jobId, userId },
      { removeOnComplete: 100, removeOnFail: 100 },
    );
    try {
      await Promise.race([add, timeout]);
    } finally {
      clearTimeout(timer);
      add.catch(() => undefined);
    }
  }
}
