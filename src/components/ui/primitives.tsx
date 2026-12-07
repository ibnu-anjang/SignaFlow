'use client';

import React from 'react';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[#1c232f]">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-[#6c757d]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`dk-card min-w-0 max-w-full ${className}`}>{children}</div>;
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#edf0f5] px-4 sm:px-5 py-3.5 sm:py-4 min-w-0">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-[#1c232f] break-words">{title}</h2>
        {subtitle && <p className="text-xs text-[#6c757d] mt-0.5 break-words">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0 max-w-full">{action}</div>}
    </div>
  );
}

export function Button({
  variant = 'default',
  size = 'md',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'success' | 'danger' | 'ghost' | 'warning';
  size?: 'sm' | 'md';
}) {
  const variants = {
    default: 'border border-[#dbe0e5] bg-white text-[#3e4853] hover:bg-[#f8f9fa]',
    primary: 'bg-[var(--sf-primary)] text-white hover:bg-[var(--sf-primary-hover)] border border-transparent shadow-xs',
    success: 'bg-[#17c666] text-white hover:bg-[#13aa57] border border-transparent shadow-xs',
    danger: 'bg-[#ea4d4d] text-white hover:bg-[#d63b3b] border border-transparent',
    warning: 'bg-[#ffa21d] text-white hover:bg-[#e58c0e] border border-transparent',
    ghost: 'border border-transparent bg-transparent text-[#5b6b79] hover:bg-[#f3f5f7]',
  };
  const sizes = {
    sm: 'px-2.5 py-1.5 text-xs',
    md: 'px-3.5 py-2 text-sm',
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${variants[variant]} ${sizes[size]} ${className}`}
    />
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'primary';
}) {
  const tones = {
    neutral: 'bg-[#f3f5f7] text-[#5b6b79] border-[#dbe0e5]',
    primary: 'bg-[#f0effd] text-[#5b4ee6] border-[#d7d3fb]',
    success: 'bg-[#e7f9ef] text-[#0f914a] border-[#bcefd2]',
    warning: 'bg-[#fff5e6] text-[#c27400] border-[#ffe0b2]',
    danger: 'bg-[#fdecec] text-[#c93535] border-[#f9c6c6]',
    info: 'bg-[#e8f9fb] text-[#148794] border-[#bcebf0]',
  };
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Alert({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'success' | 'warning' | 'danger';
  children: React.ReactNode;
}) {
  const styles = {
    info: 'border-[#bcebf0] bg-[#e8f9fb] text-[#148794]',
    success: 'border-[#bcefd2] bg-[#e7f9ef] text-[#0f914a]',
    warning: 'border-[#ffe0b2] bg-[#fff5e6] text-[#a36200]',
    danger: 'border-[#f9c6c6] bg-[#fdecec] text-[#b92c2c]',
  };
  return <div className={`rounded-lg border px-4 py-3 text-sm font-medium ${styles[tone]}`}>{children}</div>;
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[#3e4853] mb-1.5">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-[#6c757d]">{hint}</p>}
    </div>
  );
}

export const inputClass =
  'w-full min-w-0 rounded-lg border border-[#dbe0e5] bg-white px-3 py-2 text-sm text-[#1c232f] placeholder:text-[#8996a4] focus:border-[#7267ef] focus:outline-none focus:ring-2 focus:ring-[#7267ef]/20';

export const filterInputClass =
  'rounded-lg border border-[#dbe0e5] bg-white px-2.5 py-1.5 text-xs text-[#1c232f] focus:border-[#7267ef] focus:outline-none';

export const checkboxClass = 'h-4 w-4 rounded border-[#bec8d0] accent-[#7267ef] cursor-pointer';

/** Wadah tabel desktop: tinggi dibatasi + scroll internal + header tabel menempel di atas. */
export const tableScrollClass =
  'hidden md:block overflow-auto max-h-[65vh] [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10';

/** Bar aksi massal yang muncul saat ada baris dicentang. */
export function BulkBar({
  count,
  total,
  onSelectAll,
  onClear,
  onDelete,
  deleting,
  deleteLabel = 'Hapus Terpilih',
  extra,
}: {
  count: number;
  total: number;
  onSelectAll: () => void;
  onClear: () => void;
  onDelete: () => void;
  deleting?: boolean;
  deleteLabel?: string;
  extra?: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div className="sticky top-[60px] lg:top-[70px] z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[#d7d3fb] bg-[#f0effd] px-4 sm:px-5 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2 text-[#4c3fd9] font-semibold">
        <span>{count} dipilih</span>
        {count < total && (
          <button type="button" onClick={onSelectAll} className="underline cursor-pointer">
            Pilih semua {total} hasil
          </button>
        )}
        <button type="button" onClick={onClear} className="text-[#6c757d] underline cursor-pointer">
          Batal
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {extra}
        <Button size="sm" variant="danger" onClick={onDelete} disabled={deleting}>
          {deleting ? 'Menghapus...' : `${deleteLabel} (${count})`}
        </Button>
      </div>
    </div>
  );
}

/** Navigasi halaman sederhana di bawah tabel. */
export function Pager({
  page,
  totalPages,
  total,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onChange: (p: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#edf0f5] px-4 sm:px-5 py-3 text-xs text-[#5b6b79]">
      <span>
        Halaman <strong>{page}</strong> dari {totalPages} • {total} data
      </span>
      <div className="flex gap-1.5">
        <Button size="sm" onClick={() => onChange(1)} disabled={page <= 1}>«</Button>
        <Button size="sm" onClick={() => onChange(page - 1)} disabled={page <= 1}>‹ Sebelumnya</Button>
        <Button size="sm" onClick={() => onChange(page + 1)} disabled={page >= totalPages}>Berikutnya ›</Button>
        <Button size="sm" onClick={() => onChange(totalPages)} disabled={page >= totalPages}>»</Button>
      </div>
    </div>
  );
}
