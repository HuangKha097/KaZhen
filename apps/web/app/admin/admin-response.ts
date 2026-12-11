import type { PagedResponse } from "./admin-types";

/** Reject malformed pages before a component can call .map(). */
export function parseAdminPage<T>(value: unknown): PagedResponse<T> {
  const page = value as Partial<PagedResponse<T>> | null;
  const meta = page?.meta;
  if (!Array.isArray(page?.data) || !meta ||
    !Number.isSafeInteger(meta.page) || meta.page < 1 ||
    !Number.isSafeInteger(meta.limit) || meta.limit < 1 ||
    !Number.isSafeInteger(meta.total) || meta.total < 0 ||
    !Number.isSafeInteger(meta.totalPages) || meta.totalPages < 0) {
    throw {
      statusCode: 502,
      code: "ADMIN_RESPONSE_INVALID",
      message: "Admin API returned an invalid list response. Refresh to retry.",
    };
  }
  return page as PagedResponse<T>;
}
