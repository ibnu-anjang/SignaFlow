'use client';

import { useEffect, useMemo, useState } from 'react';

/**
 * Paginasi + pilih-banyak (checkbox) di sisi klien untuk tabel panjang.
 * - `pageItems`   : baris yang ditampilkan di halaman aktif
 * - `selected`    : Set id yang dicentang (bertahan antar halaman, dibersihkan otomatis jika item hilang)
 * - `allOnPageSelected` / `toggleAllOnPage` : untuk checkbox "pilih semua" di header
 * - `selectAllFiltered` : centang SEMUA hasil filter (bukan cuma halaman ini)
 */
export function useTableSelection<T extends { id: string }>(items: T[], pageSize = 20) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page !== safePage) setPage(safePage);
  }, [page, safePage]);

  // Buang id yang sudah tidak ada di daftar (mis. setelah dihapus / filter berubah)
  useEffect(() => {
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      const valid = new Set(items.map((i) => i.id));
      const next = new Set([...prev].filter((id) => valid.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const pageItems = useMemo(
    () => items.slice((safePage - 1) * pageSize, safePage * pageSize),
    [items, safePage, pageSize],
  );

  const allOnPageSelected = pageItems.length > 0 && pageItems.every((i) => selected.has(i.id));

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllOnPage() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) pageItems.forEach((i) => next.delete(i.id));
      else pageItems.forEach((i) => next.add(i.id));
      return next;
    });
  }

  function selectAllFiltered() {
    setSelected(new Set(items.map((i) => i.id)));
  }

  function clearSelection() {
    setSelected(new Set());
  }

  return {
    page: safePage,
    setPage,
    totalPages,
    pageItems,
    selected,
    selectedIds: [...selected],
    allOnPageSelected,
    toggleOne,
    toggleAllOnPage,
    selectAllFiltered,
    clearSelection,
  };
}
