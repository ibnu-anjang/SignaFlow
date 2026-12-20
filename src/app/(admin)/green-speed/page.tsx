'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Flag, Pencil, PowerOff, Search, Trash2 } from 'lucide-react';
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
  const [queueOrder, setQueueOrder] = useState(1);
  const [replaceActive, setReplaceActive] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [scopeFilter, setScopeFilter] = useState<'ALL' | 'TODAY' | 'UPCOMING'>('ALL');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [reordering, setReordering] = useState(false);

  // Unified Bottom Bar: Running Text + Jam Live (Ala Mall)
  const [tickerDeviceId, setTickerDeviceId] = useState('');
  const [tickerText, setTickerText] = useState('★ Promo Driving Range 30% • Turnamen Minggu 06:30 WIB • Selamat Datang di Club House');
  const [tickerEnabled, setTickerEnabled] = useState(false);
  const [showClock, setShowClock] = useState(true);
  const [savingTicker, setSavingTicker] = useState(false);

  const todayYmd = formatLocalYmd();
  const tomorrowYmd = formatLocalYmd(new Date(Date.now() + 86_400_000));

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((g) => {
      if (statusFilter === 'ACTIVE' && !g.isActive) return false;
      if (statusFilter === 'INACTIVE' && g.isActive) return false;
      if (scopeFilter === 'TODAY' && (g.startDate > todayYmd || (g.endDate && g.endDate < todayYmd))) return false;
      if (scopeFilter === 'UPCOMING' && g.startDate <= todayYmd) return false;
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
  }, [items, search, statusFilter, scopeFilter, todayYmd, deviceFilter]);

  const sel = useTableSelection(filteredItems, 20);

  async function loadAll() {
    try {
      const [g, d] = await Promise.all([
        apiFetch<{ items: GreenSpeedNoticeDTO[] }>('/api/v1/green-speeds'),
        apiFetch<{ items: DeviceSummaryDTO[] }>('/api/v1/devices'),
      ]);
      setItems(g.items);
      setDevices(d.items);
      const firstDev = d.items[0];
      if (firstDev) {
        if (firstDev.tickerText) setTickerText(firstDev.tickerText);
        if (typeof firstDev.tickerEnabled === 'boolean') setTickerEnabled(firstDev.tickerEnabled);
        if (typeof firstDev.showClock === 'boolean') setShowClock(firstDev.showClock);
      }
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
    setQueueOrder(1);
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
    setQueueOrder(g.queueOrder || 1);
    setIsActive(g.isActive);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleMoveQueue(g: GreenSpeedNoticeDTO, dir: -1 | 1) {
    const idx = items.findIndex((x) => x.id === g.id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setItems(copy.map((it, i) => ({ ...it, queueOrder: i + 1 })));
    setReordering(true);
    try {
      await apiJson('/api/v1/green-speeds/reorder', 'PATCH', { orderedIds: copy.map((x) => x.id) });
      toast.success(`Urutan antri "${g.speedText}" diubah ke #${target + 1}.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mengubah urutan.');
      await loadAll();
    } finally {
      setReordering(false);
    }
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
      queueOrder,
      priority: 50,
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

  async function handleSaveTicker(e: React.FormEvent) {
    e.preventDefault();
    setSavingTicker(true);
    try {
      const res = await apiJson<{ updatedCount: number }>('/api/v1/devices/ticker', 'POST', {
        deviceId: tickerDeviceId || null,
        tickerText: tickerText.trim() || null,
        tickerEnabled,
        showClock,
      });
      toast.success(`Footer Running Text & Jam berhasil dikirim ke ${res.updatedCount} TV!`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menyimpan Running Text & Jam.');
    } finally {
      setSavingTicker(false);
    }
  }

  const activeCount = items.filter((i) => i.isActive).length;
  const inactiveIds = items.filter((i) => !i.isActive).map((i) => i.id);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Info Bar & Green Speed"
        description="Kelola Green Speed lapangan (skala antrian #1, #2...), Running Text promo, & Jam Live di strip footer layar TV."
        actions={
          <Button variant="warning" onClick={handleDisableAll} disabled={activeCount === 0}>
            <PowerOff className="h-4 w-4" />
            Matikan Semua di TV ({activeCount})
          </Button>
        }
      />

      {/* LIVE MINI PREVIEW UNIFIED BOTTOM BAR */}
      <Card className="overflow-hidden border-[#dbe0e5]">
        <div className="px-4 py-2 bg-[#f8f9fc] border-b border-[#edf0f5] flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#1c232f]">Preview Strip Bawah Layar TV (Live)</span>
          <span className="text-[11px] text-[#6c757d]">Otomatis menyesuaikan saat kamu mengetik</span>
        </div>
        <div className="bg-[#0b1220] px-3 sm:px-4 py-2.5 text-white flex items-center gap-3 overflow-hidden">
          {/* Left: Green Speed */}
          <div className="shrink-0 flex items-center gap-2 rounded-lg bg-[#16a34a]/20 border border-[#22c55e]/40 px-2.5 py-1.5">
            <span className="h-2 w-2 rounded-full bg-[#22c55e] animate-pulse" />
            <div className="leading-tight">
              <div className="text-[9px] uppercase tracking-wider text-emerald-300 font-semibold">
                {title || 'GREEN SPEED'}
              </div>
              <div className="text-xs sm:text-sm font-bold text-white">
                {speedText || items.find((x) => x.isActive)?.speedText || '—'}
              </div>
            </div>
          </div>

          {/* Center: Running Text */}
          <div className="flex-1 min-w-0 overflow-hidden">
            {tickerEnabled && tickerText.trim() ? (
              <div className="text-xs sm:text-sm font-medium text-slate-100 truncate">
                <span className="inline-block mr-2 rounded bg-[#7267ef]/30 px-1.5 py-0.5 text-[10px] font-bold text-[#c4bfff]">INFO</span>
                {tickerText}
              </div>
            ) : (
              <div className="text-xs text-slate-400 italic truncate">
                Running text nonaktif / belum diisi
              </div>
            )}
          </div>

          {/* Right: Live Clock */}
          {showClock && (
            <div className="shrink-0 text-right border-l border-white/15 pl-3 leading-tight">
              <div className="font-mono text-xs sm:text-sm font-bold text-white">
                {new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB
              </div>
              <div className="text-[10px] text-slate-300 hidden sm:block">
                {new Date().toLocaleDateString('id-ID', { weekday: 'short', day: '2-digit', month: 'short' })}
              </div>
            </div>
          )}
        </div>
      </Card>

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
                <div className="space-y-1.5">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStartDate(todayYmd)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                        startDate === todayYmd ? 'bg-[#7267ef] text-white border-[#7267ef]' : 'bg-white text-[#5b6b79] border-[#dbe0e5]'
                      }`}
                    >
                      Hari Ini
                    </button>
                    <button
                      type="button"
                      onClick={() => setStartDate(tomorrowYmd)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                        startDate === tomorrowYmd ? 'bg-[#17c666] text-white border-[#17c666]' : 'bg-white text-[#5b6b79] border-[#dbe0e5]'
                      }`}
                    >
                      Besok (H+1)
                    </button>
                  </div>
                  <input type="date" required className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </div>
              </Field>
              <Field label="Tanggal Selesai (opsional)" hint={startDate > todayYmd ? 'Mode Besok: info hari ini tetap tayang sampai 23:59!' : undefined}>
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
                <Field label="Urutan Antri (#1, #2...)">
                  <input
                    type="number"
                    min={1}
                    max={999}
                    required
                    className={inputClass}
                    value={queueOrder}
                    onChange={(e) => setQueueOrder(Number(e.target.value || 1))}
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

      {/* UNIFIED BOTTOM BAR: RUNNING TEXT & JAM LIVE (ALA MALL) */}
      <Card>
        <CardHeader
          title="Footer Running Text & Jam Live (1 Bar Terpadu dengan Green Speed)"
          subtitle="Tampil rapi di 1 strip bawah layar TV tanpa saling timpa: Green Speed (kiri) • Running Text (tengah) • Jam Live (kanan)"
        />
        <form onSubmit={handleSaveTicker} className="p-4 sm:p-5 space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <Field label="Target TV">
              <select
                className={inputClass}
                value={tickerDeviceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setTickerDeviceId(id);
                  const dev = devices.find((d) => d.id === id);
                  if (dev) {
                    setTickerText(dev.tickerText || '');
                    setTickerEnabled(Boolean(dev.tickerEnabled));
                    setShowClock(dev.showClock !== false);
                  }
                }}
              >
                <option value="">Semua TV (Broadcast)</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </Field>
            <div className="md:col-span-2">
              <Field label="Teks Berjalan (Running Text / Info Promo)">
                <input
                  type="text"
                  maxLength={500}
                  className={inputClass}
                  value={tickerText}
                  onChange={(e) => setTickerText(e.target.value)}
                  placeholder="★ Diskon 30% Driving Range • Turnamen Minggu 06:30 WIB..."
                />
              </Field>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#3e4853]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className={checkboxClass} checked={tickerEnabled} onChange={(e) => setTickerEnabled(e.target.checked)} />
                Aktifkan Running Text
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className={checkboxClass} checked={showClock} onChange={(e) => setShowClock(e.target.checked)} />
                Tampilkan Jam &amp; Tanggal Live
              </label>
            </div>
            <Button type="submit" variant="primary" disabled={savingTicker}>
              {savingTicker ? 'Menyimpan...' : 'Simpan & Push Footer ke TV'}
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Antrian & Riwayat Green Speed"
          subtitle={`Menampilkan ${filteredItems.length} data • Default hanya menampilkan yang Aktif agar tidak menumpuk`}
          action={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="inline-flex rounded-lg border border-[#dbe0e5] bg-[#f8f9fa] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => { setStatusFilter('ACTIVE'); sel.setPage(1); }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    statusFilter === 'ACTIVE' ? 'bg-[#7267ef] text-white' : 'text-[#5b6b79]'
                  }`}
                >
                  Aktif ({activeCount})
                </button>
                <button
                  type="button"
                  onClick={() => { setStatusFilter('INACTIVE'); sel.setPage(1); }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    statusFilter === 'INACTIVE' ? 'bg-[#7267ef] text-white' : 'text-[#5b6b79]'
                  }`}
                >
                  Riwayat ({inactiveIds.length})
                </button>
                <button
                  type="button"
                  onClick={() => { setStatusFilter('ALL'); sel.setPage(1); }}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    statusFilter === 'ALL' ? 'bg-[#7267ef] text-white' : 'text-[#5b6b79]'
                  }`}
                >
                  Semua ({items.length})
                </button>
              </div>
              <div className="relative flex-1 sm:flex-initial min-w-[130px]">
                <Search className="h-3.5 w-3.5 text-[#8996a4] absolute left-2.5 top-2" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); sel.setPage(1); }}
                  placeholder="Cari teks..."
                  className={`${filterInputClass} w-full sm:w-36 pl-8`}
                />
              </div>
              <select
                value={scopeFilter}
                onChange={(e) => { setScopeFilter(e.target.value as 'ALL' | 'TODAY' | 'UPCOMING'); sel.setPage(1); }}
                className={filterInputClass}
              >
                <option value="ALL">Semua Tanggal</option>
                <option value="TODAY">Hari Ini</option>
                <option value="UPCOMING">Besok / Terjadwal</option>
              </select>
              <select
                value={deviceFilter}
                onChange={(e) => { setDeviceFilter(e.target.value); sel.setPage(1); }}
                className={`${filterInputClass} max-w-[140px]`}
              >
                <option value="">Semua TV</option>
                <option value="broadcast">Broadcast</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              {inactiveIds.length > 0 && (
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => handleBulkDelete(inactiveIds, `Hapus ${inactiveIds.length} data riwayat Green Speed yang NONAKTIF?`)}
                  disabled={bulkDeleting}
                >
                  <Trash2 className="h-3.5 w-3.5 text-[#ea4d4d]" />
                  Bersihkan Riwayat ({inactiveIds.length})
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
                      <div className="text-xs font-medium text-[#3e4853]">{g.title} • Antri #{g.queueOrder}</div>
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
                  <Button size="sm" onClick={() => handleMoveQueue(g, -1)} disabled={reordering} title="Naikkan antrian">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" onClick={() => handleMoveQueue(g, 1)} disabled={reordering} title="Turunkan antrian">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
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
                <th className="px-3 py-3">Antrian</th>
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
                  <td colSpan={7} className="px-5 py-8 text-center text-[#8996a4]">
                    Tidak ada data Green Speed pada tab ini.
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
                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Badge tone="primary">#{g.queueOrder}</Badge>
                        <button type="button" disabled={reordering} onClick={() => handleMoveQueue(g, -1)} className="p-1 rounded hover:bg-[#edf0f5] text-[#5b6b79] cursor-pointer disabled:opacity-40" title="Naikkan antrian">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" disabled={reordering} onClick={() => handleMoveQueue(g, 1)} className="p-1 rounded hover:bg-[#edf0f5] text-[#5b6b79] cursor-pointer disabled:opacity-40" title="Turunkan antrian">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#0f914a]">{g.speedText}</div>
                      <div className="text-xs text-[#3e4853]">{g.title}</div>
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
