import { ArgumentsHost, Catch, HttpException, HttpStatus } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@jobos/database';

/** Turns expected database errors into client errors instead of a generic 500. */
export function toHttpException(error: unknown): HttpException | null {
  if (error instanceof Prisma.PrismaClientValidationError) {
    // The original message echoes the query, so it is not returned.
    return new HttpException('Invalid data', HttpStatus.BAD_REQUEST);
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2025':
      case 'P2003':
        return new HttpException('Record not found', HttpStatus.NOT_FOUND);
      case 'P2002':
        return new HttpException('This already exists', HttpStatus.CONFLICT);
      case 'P2000':
      case 'P2020':
        return new HttpException('A value is too long or out of range', HttpStatus.BAD_REQUEST);
    }
  }
  return null;
}

@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientValidationError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost) {
    super.catch(toHttpException(error) ?? error, host);
  }
}
