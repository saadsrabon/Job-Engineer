import { OmitType, PartialType } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PipelineStage } from '@jobos/database';

export class CreateJobDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  title!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  company!: string;

  /** Rendered as a link, so only web addresses are accepted. */
  @IsOptional()
  @IsString()
  @Matches(/^https?:\/\//i, { message: 'url must start with http:// or https://' })
  url?: string;

  @IsOptional()
  @IsString()
  source?: string;

  @IsOptional()
  @IsString()
  location?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  salaryMin?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  salaryMax?: number;

  @IsOptional()
  @IsEnum(PipelineStage)
  stage?: PipelineStage;
}

/** Stage changes go through PATCH /jobs/:id/stage so they are recorded in the history. */
export class UpdateJobDto extends PartialType(OmitType(CreateJobDto, ['stage'] as const)) {}
