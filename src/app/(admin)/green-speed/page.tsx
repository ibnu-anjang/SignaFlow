'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Flag, Pencil, PowerOff, Search, Trash2 } from 'lucide-react';
import { apiFetch, apiJson, ApiClientError, formatDateTimeLocal, formatLocalYmd } from '@/lib/api-client';
import { useTableSelection } from '@/lib/use-table-selection';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import {
  Badge,
  BulkBar,
  Button,
  Card,
  CardHeader,
  checkboxClass,
  Field,
  filterInputClass,
  inputClass,
  PageHeader,
  Pager,
  tableScrollClass,
} from '@/components/ui/primitives';
import type { DeviceSummaryDTO, GreenSpeedNoticeDTO } from '@/types/contracts';

export default function GreenSpeedPage() {
  const { toast, confirm } = useFeedback();
  const [items, setItems] = useState<GreenSpeedNoticeDTO[]>([]);
  const [devices, setDevices] = useState<DeviceSummaryDTO[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('Green Speed Today');
  const [speedText, setSpeedText] = useState('10.8 ft (Fast)');
  const [notes, setNotes] = useState('Kondisi rumput kering, angin tenang');
  const [measuredAt, setMeasuredAt] = useState(formatDateTimeLocal());
  const [deviceId, setDeviceId] = useState('');
  const [startDate, setStartDate] = useState(formatLocalYmd());
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('00:00');
  const [endTime, setEndTime] = useState('23:59');
  const [priority, setPriority] = useState(95);
  const [replaceActive, setReplaceActive] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((g) => {
      if (statusFilter === 'ACTIVE' && !g.isActive) return false;
      if (statusFilter === 'INACTIVE' && g.isActive) return false;
      if (deviceFilter === 'broadcast' && g.deviceId !== null) return false;
      if (deviceFilter && deviceFilter !== 'broadcast' && g.deviceId !== deviceFilter) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.speedText.toLowerCase().includes(q) ||
        (g.notes || '').toLowerCase().includes(q) ||
        (g.deviceName || 'semua tv').toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter, deviceFilter]);

  const sel = useTableSelection(filteredItems, 20);

  async function loadAll() {
    try {
      const [g, d] = await Promise.all([
        apiFetch<{ items: GreenSpeedNoticeDTO[] }>('/api/v1/green-speeds'),
        apiFetch<{ items: DeviceSummaryDTO[] }>('/api/v1/devices'),
      ]);
      setItems(g.items);
      setDevices(d.items);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat Green Speed.');
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetForm() {
    setEditingId(null);
    setTitle('Green Speed Today');
    setSpeedText('10.8 ft (Fast)');
    setNotes('Kondisi rumput kering, angin tenang');
    setMeasuredAt(formatDateTimeLocal());
    setDeviceId('');
    setStartDate(formatLocalYmd());
    setEndDate('');
    setStartTime('00:00');
    setEndTime('23:59');
    setPriority(95);
    setReplaceActive(true);
    setIsActive(true);
  }

  function startEdit(g: GreenSpeedNoticeDTO) {
    setEditingId(g.id);
    setTitle(g.title);
    setSpeedText(g.speedText);
    setNotes(g.notes || '');
    setMeasuredAt(formatDateTimeLocal(new Date(g.measuredAt)));
    setDeviceId(g.deviceId || '');
    setStartDate(g.startDate);
    setEndDate(g.endDate || '');
    setStartTime(g.startTime);
    setEndTime(g.endTime === '24:00' ? '23:59' : g.endTime);
    setPriority(g.priority);
    setIsActive(g.isActive);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      title,
      speedText,
      notes: notes || null,
      measuredAt: new Date(measuredAt).toISOString(),
      deviceId: deviceId || null,
      startDate,
      endDate: endDate || null,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startTime,
      endTime,
      priority,
      isActive,
      ...(!editingId ? { replaceActive } : {}),
    };
    try {
      if (editingId) {
        await apiJson(`/api/v1/green-speeds/${editingId}`, 'PUT', payload);
        toast.success(`Green Speed "${speedText}" diperbarui & langsung dikirim ke TV.`);
      } else {
        await apiJson('/api/v1/green-speeds', 'POST', payload);
        toast.success(`Green Speed "${speedText}" langsung di-push ke layar TV!`);
      }
      resetForm();
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menyimpan Green Speed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(g: GreenSpeedNoticeDTO) {
    const next = !g.isActive;
    try {
      await apiJson(`/api/v1/green-speeds/${g.id}`, 'PATCH', {
        isActive: next,
        exclusive: next, // Jika diaktifkan, langsung gantikan banner lama agar pasti tampil di TV
      });
      toast.success(next ? `"${g.speedText}" sekarang AKTIF tampil di TV!` : `"${g.speedText}" dinonaktifkan dari TV.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mengubah status.');
    }
  }

  async function handleDisableAll() {
    const activeCount = items.filter((i) => i.isActive).length;
    if (activeCount === 0) {
      toast.info('Semua banner Green Speed sudah nonaktif.');
      return;
    }
    const ok = await confirm({
      title: 'Matikan Semua Banner Green Speed?',
      message: `${activeCount} banner Green Speed aktif akan dinonaktifkan sehingga tidak tampil di seluruh TV Kiosk.`,
      confirmLabel: 'Matikan Semua',
      variant: 'warning',
    });
    if (!ok) return;
    try {
      const res = await apiJson<{ disabledCount: number }>('/api/v1/green-speeds/disable-all', 'POST', { deviceId: null });
      toast.success(`${res.disabledCount} banner Green Speed dimatikan di seluruh TV.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mematikan Green Speed.');
    }
  }

  async function handleDelete(g: GreenSpeedNoticeDTO) {
    const ok = await confirm({
      title: 'Hapus Info Green Speed?',
      message: `Data "${g.speedText}" (${g.title}) akan dihapus dari database.`,
      confirmLabel: 'Ya, Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiJson(`/api/v1/green-speeds/${g.id}`, 'DELETE');
      if (editingId === g.id) resetForm();
      toast.success('Data Green Speed dihapus.');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus.');
    }
  }

  async function handleBulkDelete(ids: string[], label?: string) {
    const ok = await confirm({
      title: 'Hapus Info Green Speed Terpilih?',
      message: label || `${ids.length} data Green Speed akan dihapus permanen dari database.`,
      confirmLabel: `Hapus (${ids.length})`,
      variant: 'danger',
    });
    if (!ok) return;
    setBulkDeleting(true);
    try {
      const res = await apiJson<{ deletedCount: number }>('/api/v1/green-speeds/bulk-delete', 'POST', { ids });
      if (editingId && ids.includes(editingId)) resetForm();
      sel.clearSelection();
      toast.success(`${res.deletedCount} data Green Speed dihapus.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus data terpilih.');
    } finally {
      setBulkDeleting(false);
    }
  }

  const activeCount = items.filter((i) => i.isActive).length;
  const inactiveIds = items.filter((i) => !i.isActive).map((i) => i.id);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Green Speed Golf"
        description="Input, edit, aktifkan, atau matikan banner kecepatan rumput green di layar TV Kiosk secara real-time."
        actions={
          <Button variant="warning" onClick={handleDisableAll} disabled={activeCount === 0}>
            <PowerOff className="h-4 w-4" />
            Matikan Semua di TV ({activeCount})
          </Button>
        }
      />

      <Card>
        <CardHeader
          title={editingId ? 'Edit Green Speed Golf' : 'Push Green Speed Baru ke TV'}
          subtitle="Default menggantikan banner aktif sebelumnya agar angka baru langsung tampil di TV"
          action={editingId && <Button size="sm" onClick={resetForm}>Batal Edit</Button>}
        />
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-3.5 min-w-0">
            <Field label="Judul Label">
              <input type="text" required className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Nilai / Teks Green Speed">
              <input
                type="text"
                required
                className={inputClass}
                value={speedText}
                onChange={(e) => setSpeedText(e.target.value)}
                placeholder="10.8 ft (Fast)"
              />
            </Field>
            <Field label="Catatan Lapangan (opsional)">
              <input type="text" className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Field label="Waktu Pengukuran">
              <input type="datetime-local" required className={inputClass} value={measuredAt} onChange={(e) => setMeasuredAt(e.target.value)} />
            </Field>
          </div>

          <div className="space-y-3.5 min-w-0">
            <Field label="Target TV Kiosk">
              <select className={inputClass} value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                <option value="">Semua TV (Broadcast)</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Tanggal Mulai Tampil">
                <input type="date" required className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </Field>
              <Field label="Tanggal Selesai (opsional)">
                <input type="date" className={inputClass} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </Field>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Field label="Jam Mulai">
                <input type="time" required className={inputClass} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </Field>
              <Field label="Jam Selesai">
                <input type="time" required className={inputClass} value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </Field>
              <div className="col-span-2 sm:col-span-1">
                <Field label="Prioritas">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    className={inputClass}
                    value={priority}
                    onChange={(e) => setPriority(Number(e.target.value || 95))}
                  />
                </Field>
              </div>
            </div>

            {!editingId ? (
              <label className="flex items-center gap-2 text-xs font-medium text-[#3e4853] cursor-pointer">
                <input type="checkbox" checked={replaceActive} onChange={(e) => setReplaceActive(e.target.checked)} />
                Nonaktifkan Green Speed lama secara otomatis (agar info ini langsung tampil)
              </label>
            ) : (
              <label className="flex items-center gap-2 text-xs font-medium text-[#3e4853] cursor-pointer">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Tampilkan banner (aktif)
              </label>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="submit" variant={editingId ? 'success' : 'primary'} className="w-full sm:w-auto" disabled={saving}>
                <Flag className="h-4 w-4" />
                {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan & Push ke TV'}
              </Button>
              {editingId && <Button type="button" onClick={resetForm}>Batal</Button>}
            </div>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Riwayat & Jadwal Green Speed"
          subtitle={`Menampilkan ${filteredItems.length} dari ${items.length} data • ${activeCount} aktif`}
          action={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial min-w-[140px]">
                <Search className="h-3.5 w-3.5 text-[#8996a4] absolute left-2.5 top-2" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); sel.setPage(1); }}
                  placeholder="Cari teks / catatan..."
                  className={`${filterInputClass} w-full sm:w-44 pl-8`}
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE'); sel.setPage(1); }}
                className={filterInputClass}
              >
                <option value="ALL">Semua Status</option>
                <option value="ACTIVE">Tampil (Aktif)</option>
                <option value="INACTIVE">Nonaktif</option>
              </select>
              <select
                value={deviceFilter}
                onChange={(e) => { setDeviceFilter(e.target.value); sel.setPage(1); }}
                className={`${filterInputClass} max-w-[150px]`}
              >
                <option value="">Semua Target TV</option>
                <option value="broadcast">Semua TV (Broadcast)</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              {inactiveIds.length > 0 && (
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => handleBulkDelete(inactiveIds, `Hapus ${inactiveIds.length} data Green Speed yang berstatus NONAKTIF?`)}
                  disabled={bulkDeleting}
                >
                  <Trash2 className="h-3.5 w-3.5 text-[#ea4d4d]" />
                  Bersihkan Nonaktif ({inactiveIds.length})
                </Button>
              )}
            </div>
          }
        />

        <BulkBar
          count={sel.selected.size}
          total={filteredItems.length}
          onSelectAll={sel.selectAllFiltered}
          onClear={sel.clearSelection}
          onDelete={() => handleBulkDelete(sel.selectedIds)}
          deleting={bulkDeleting}
        />

        {/* Mobile Card View (< md) */}
        <div className="md:hidden divide-y divide-[#edf0f5] max-h-[65vh] overflow-y-auto">
          {sel.pageItems.length > 0 && (
            <div className="px-4 py-2 bg-[#f8f9fa] flex items-center justify-between text-xs text-[#5b6b79]">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" className={checkboxClass} checked={sel.allOnPageSelected} onChange={sel.toggleAllOnPage} />
                Pilih semua di halaman ({sel.pageItems.length})
              </label>
            </div>
          )}
          {filteredItems.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#8996a4]">Tidak ada data Green Speed yang cocok dengan filter.</div>
          ) : (
            sel.pageItems.map((g) => (
              <div key={g.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      className={`${checkboxClass} mt-1 shrink-0`}
                      checked={sel.selected.has(g.id)}
                      onChange={() => sel.toggleOne(g.id)}
                    />
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[#0f914a]">{g.speedText}</div>
                      <div className="text-xs font-medium text-[#3e4853]">{g.title} • P{g.priority}</div>
                    </div>
                  </label>
                  <Badge tone={g.isActive ? 'success' : 'neutral'}>{g.isActive ? 'TAMPIL' : 'NONAKTIF'}</Badge>
                </div>
                {g.notes && <div className="text-xs text-[#6c757d]">{g.notes}</div>}
                <div className="text-xs text-[#5b6b79] flex flex-wrap justify-between gap-1">
                  <span>{g.deviceName || 'Semua TV'}</span>
                  <span className="font-mono font-semibold">{g.startTime}–{g.endTime}</span>
                </div>
                <div className="flex gap-1.5 pt-1">
                  <Button
                    size="sm"
                    variant={g.isActive ? 'warning' : 'success'}
                    className="flex-1"
                    onClick={() => handleToggleActive(g)}
                  >
                    {g.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {g.isActive ? 'Nonaktifkan' : 'Tampilkan'}
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => startEdit(g)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => handleDelete(g)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table View (md+) */}
        <div className={tableScrollClass}>
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f8f9fa] text-[11px] font-bold uppercase text-[#5b6b79]">
              <tr>
                <th className="pl-5 pr-2 py-3 w-10">
                  <input
                    type="checkbox"
                    className={checkboxClass}
                    checked={sel.allOnPageSelected}
                    onChange={sel.toggleAllOnPage}
                    title="Pilih semua di halaman ini"
                  />
                </th>
                <th className="px-4 py-3">Label &amp; Kecepatan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Jadwal Tampil</th>
                <th className="px-4 py-3">Target TV</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f5]">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-[#8996a4]">
                    Tidak ada data Green Speed yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                sel.pageItems.map((g) => (
                  <tr key={g.id} className={`hover:bg-[#f8f9fc] ${sel.selected.has(g.id) ? 'bg-[#f6f5fe]' : ''}`}>
                    <td className="pl-5 pr-2 py-3">
                      <input
                        type="checkbox"
                        className={checkboxClass}
                        checked={sel.selected.has(g.id)}
                        onChange={() => sel.toggleOne(g.id)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#0f914a]">{g.speedText}</div>
                      <div className="text-xs text-[#3e4853]">{g.title} • Prioritas {g.priority}</div>
                      {g.notes && <div className="text-xs text-[#8996a4]">{g.notes}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={g.isActive ? 'success' : 'neutral'}>{g.isActive ? 'TAMPIL' : 'NONAKTIF'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5b6b79]">
                      <div>{g.startDate}{g.endDate ? ` s/d ${g.endDate}` : ''}</div>
                      <div className="font-mono">{g.startTime} – {g.endTime}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <Badge tone="neutral">{g.deviceName || 'Semua TV'}</Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <Button
                          size="sm"
                          variant={g.isActive ? 'warning' : 'success'}
                          onClick={() => handleToggleActive(g)}
                        >
                          {g.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          {g.isActive ? 'Nonaktifkan' : 'Tampilkan'}
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => startEdit(g)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => handleDelete(g)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager page={sel.page} totalPages={sel.totalPages} total={filteredItems.length} onChange={sel.setPage} />
      </Card>
    </div>
  );
}
