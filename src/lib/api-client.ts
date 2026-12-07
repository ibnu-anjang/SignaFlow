import type { ApiResponse } from '@/types/contracts';

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
  });

  let json: ApiResponse<T>;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError(res.status, 'INVALID_RESPONSE', `Respons server tidak valid (HTTP ${res.status}).`);
  }

  if (!json.ok) {
    throw new ApiClientError(
      res.status,
      json.error?.code || 'REQUEST_FAILED',
      json.error?.message || `Permintaan gagal (HTTP ${res.status}).`,
      json.error?.details,
    );
  }

  return json.data;
}

export function apiJson<T>(url: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  return apiFetch<T>(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatLocalYmd(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatDateTimeLocal(d = new Date()): string {
  const ymd = formatLocalYmd(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${ymd}T${hh}:${mm}`;
}

export const DAY_LABELS = [
  { value: 0, short: 'Min', label: 'Minggu' },
  { value: 1, short: 'Sen', label: 'Senin' },
  { value: 2, short: 'Sel', label: 'Selasa' },
  { value: 3, short: 'Rab', label: 'Rabu' },
  { value: 4, short: 'Kam', label: 'Kamis' },
  { value: 5, short: 'Jum', label: 'Jumat' },
  { value: 6, short: 'Sab', label: 'Sabtu' },
] as const;

export function formatDaysOfWeek(days: number[]): string {
  if (!days || days.length === 0) return '-';
  if (days.length === 7) return 'Setiap Hari';
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join(',') === '1,2,3,4,5') return 'Senin–Jumat';
  if (sorted.join(',') === '0,6') return 'Sabtu–Minggu';
  return sorted.map((d) => DAY_LABELS.find((x) => x.value === d)?.short ?? d).join(', ');
}
