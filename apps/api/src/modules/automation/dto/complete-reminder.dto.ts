import { IsBoolean, IsOptional } from 'class-validator';

export class CompleteReminderDto {
  @IsOptional()
  @IsBoolean()
  completed?: boolean;
}
