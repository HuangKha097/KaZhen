import { BadRequestException } from "@nestjs/common";
import { PaginationDto } from "./dto.js";

// Apply both fields in the database query, before skip/limit.
export const STABLE_LIST_SORT = { createdAt: -1, _id: -1 } as const;

export function paginationWindow(query: PaginationDto) {
  const skip = (query.page - 1) * query.limit;
  if (!Number.isSafeInteger(skip)) throw new BadRequestException("Pagination offset is too large.");
  return { skip, limit: query.limit, sort: STABLE_LIST_SORT };
}

export class PageResult<T> {
  constructor(readonly data: T[], readonly meta: { page: number; limit: number; total: number; totalPages: number }) {}
}

export function pageResult<T>(data: T[], total: number, query: PaginationDto): PageResult<T> {
  return new PageResult(data, { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) });
}
