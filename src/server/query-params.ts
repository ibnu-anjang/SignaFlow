import type { ListPaginationMeta } from '@/types/contracts';

export interface TableQueryParams {
  q: string;
  sortDir: 'asc' | 'desc';
  sortBy: string;
  page: number;
  limit: number;
  skip: number;
  isPaginated: boolean;
}

export function parseTableQuery(
  searchParams: URLSearchParams,
  defaultSortBy: string,
  allowedSortFields: readonly string[],
): TableQueryParams {
  const q = searchParams.get('q')?.trim() ?? '';
  const rawDir = searchParams.get('sortDir')?.toLowerCase();
  const sortDir: 'asc' | 'desc' = rawDir === 'asc' ? 'asc' : 'desc';

  const rawSortBy = searchParams.get('sortBy')?.trim() ?? '';
  const sortBy = allowedSortFields.includes(rawSortBy) ? rawSortBy : defaultSortBy;

  const rawPage = searchParams.get('page');
  const rawLimit = searchParams.get('limit');
  const isPaginated = rawPage !== null || rawLimit !== null;

  const pageNum = Number(rawPage || '1');
  const limitNum = Number(rawLimit || '50');
  const page = Number.isInteger(pageNum) && pageNum >= 1 ? pageNum : 1;
  const limit = Number.isInteger(limitNum) && limitNum >= 1 ? Math.min(limitNum, 200) : 50;

  return {
    q,
    sortDir,
    sortBy,
    page,
    limit,
    skip: (page - 1) * limit,
    isPaginated,
  };
}

export function buildPaginationMeta(
  total: number,
  page: number,
  limit: number,
): ListPaginationMeta {
  return {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
