import { Type } from 'class-transformer';
import { UnprocessableEntityException } from '@nestjs/common';
import { IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

export const BUSINESS_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  @MaxLength(500)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 30;
}

export class BusinessDatePaginationQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @Matches(BUSINESS_DATE_PATTERN)
  fromBusinessDate?: string;

  @IsOptional()
  @IsString()
  @Matches(BUSINESS_DATE_PATTERN)
  toBusinessDate?: string;
}

export function utcBusinessDate(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new UnprocessableEntityException({
      code: 'REQUEST_FAILED',
      message: 'Business date must be a valid calendar date',
    });
  }
  return date;
}

export function optionalBusinessDateRange(from?: string, to?: string) {
  const start = from ? utcBusinessDate(from) : undefined;
  const end = to ? utcBusinessDate(to) : undefined;
  if (start && end && start > end) {
    throw new UnprocessableEntityException({
      code: 'REQUEST_FAILED',
      message: 'fromBusinessDate must not be after toBusinessDate',
    });
  }
  return {
    ...(start ? { gte: start } : {}),
    ...(end ? { lte: end } : {}),
  };
}

export function pageResult<T>(rows: T[], limit: number, cursorOf: (row: T) => string) {
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  const last = data.at(-1);
  return {
    data,
    page: { nextCursor: hasMore && last ? cursorOf(last) : null },
  };
}

export function requireCursor<T>(requested: string | undefined, cursor: T | null): T | null {
  if (requested && !cursor) {
    throw new UnprocessableEntityException({
      code: 'REQUEST_FAILED',
      message: 'Cursor is invalid or no longer available',
    });
  }
  return cursor;
}
