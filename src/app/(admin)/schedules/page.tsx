'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Eye, EyeOff, Pencil, Search, Trash2 } from 'lucide-react';
import { apiFetch, apiJson, ApiClientError, DAY_LABELS, formatDaysOfWeek, formatLocalYmd } from '@/lib/api-client';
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
import type { DeviceSummaryDTO, PlaylistDTO, ScheduleDTO, ScreenLayoutDTO } from '@/types/contracts';

export default function SchedulesPage() {
  const { toast, confirm } = useFeedback();
  const [schedules, setSchedules] = useState<ScheduleDTO[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistDTO[]>([]);
  const [devices, setDevices] = useState<DeviceSummaryDTO[]>([]);
  const [layouts, setLayouts] = useState<ScreenLayoutDTO[]>([]);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [playlistId, setPlaylistId] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [startDate, setStartDate] = useState(formatLocalYmd());
  const [endDate, setEndDate] = useState('');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [startTime, setStartTime] = useState('06:00');
  const [endTime, setEndTime] = useState('22:00');
  const [priority, setPriority] = useState(80);
  const [isActive, setIsActive] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE' | 'MISMATCH'>('ALL');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const allZones = useMemo(
    () =>
      layouts.flatMap((l) =>
        l.zones.map((z) => ({ ...z, layoutId: l.id, layoutCode: l.code, layoutName: l.name })),
      ),
    [layouts],
  );

  // Jika Target TV dipilih, saring zona hanya dari layout aktif TV itu agar tidak salah zona!
  const selectedDevice = devices.find((d) => d.id === deviceId) || null;
  const availableZones = useMemo(() => {
    if (selectedDevice?.layoutId) {
      const matched = allZones.filter((z) => z.layoutId === selectedDevice.layoutId);
      if (matched.length > 0) return matched;
    }
    return allZones;
  }, [allZones, selectedDevice]);

  function getScheduleIssues(s: ScheduleDTO) {
    const dev = s.deviceId ? devices.find((d) => d.id === s.deviceId) : null;
    const wrongLayout = Boolean(dev?.layoutId && dev.layoutId !== s.layoutId);
    const now = new Date();
    const ymd = formatLocalYmd(now);
    const hhmm = now.toTimeString().slice(0, 5);
    const day = now.getDay();
    const outOfTime =
      ymd < s.startDate ||
      Boolean(s.endDate && ymd > s.endDate) ||
      !s.daysOfWeek.includes(day) ||
      (s.endTime !== '23:59' && s.endTime !== '24:00' ? hhmm < s.startTime || hhmm >= s.endTime : hhmm < s.startTime);
    return { dev, wrongLayout, outOfTime };
  }

  const filteredSchedules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules.filter((s) => {
      const { wrongLayout } = getScheduleIssues(s);
      if (statusFilter === 'ACTIVE' && !s.isActive) return false;
      if (statusFilter === 'INACTIVE' && s.isActive) return false;
      if (statusFilter === 'MISMATCH' && !wrongLayout) return false;
      if (deviceFilter === 'broadcast' && s.deviceId !== null) return false;
      if (deviceFilter && deviceFilter !== 'broadcast' && s.deviceId !== deviceFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.playlistName.toLowerCase().includes(q) ||
        s.zone.toLowerCase().includes(q) ||
        (s.deviceName || 'semua tv').toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedules, devices, search, statusFilter, deviceFilter]);

  const sel = useTableSelection(filteredSchedules, 20);

  async function loadAll() {
    try {
      const [s, p, d, l] = await Promise.all([
        apiFetch<{ items: ScheduleDTO[] }>('/api/v1/schedules'),
        apiFetch<{ items: PlaylistDTO[] }>('/api/v1/playlists'),
        apiFetch<{ items: DeviceSummaryDTO[] }>('/api/v1/devices'),
        apiFetch<{ items: ScreenLayoutDTO[] }>('/api/v1/layouts'),
      ]);
      setSchedules(s.items);
      setPlaylists(p.items);
      setDevices(d.items);
      setLayouts(l.items);
      if (!playlistId && p.items[0]) setPlaylistId(p.items[0].id);
      if (!zoneId && l.items[0]?.zones[0]) setZoneId(l.items[0].zones[0].id);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat jadwal.');
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleDay(day: number) {
    setDaysOfWeek((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()));
  }

  function resetForm() {
    setEditingId(null);
    setName('');
    setDeviceId('');
    setStartDate(formatLocalYmd());
    setEndDate('');
    setDaysOfWeek([0, 1, 2, 3, 4, 5, 6]);
    setStartTime('06:00');
    setEndTime('22:00');
    setPriority(80);
    setIsActive(true);
  }

  function startEdit(s: ScheduleDTO) {
    setEditingId(s.id);
    setName(s.name);
    setPlaylistId(s.playlistId);
    setDeviceId(s.deviceId || '');
    setZoneId(s.zoneId);
    setStartDate(s.startDate);
    setEndDate(s.endDate || '');
    setDaysOfWeek([...s.daysOfWeek]);
    setStartTime(s.startTime);
    setEndTime(s.endTime === '24:00' ? '23:59' : s.endTime);
    setPriority(s.priority);
    setIsActive(s.isActive);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (daysOfWeek.length === 0) {
      toast.warning('Pilih minimal 1 hari tayang.');
      return;
    }
    setSaving(true);
    const payload = {
      name,
      playlistId,
      deviceId: deviceId || null,
      zoneId,
      startDate,
      endDate: endDate || null,
      daysOfWeek,
      startTime,
      endTime,
      priority,
      isActive,
    };
    try {
      if (editingId) {
        await apiJson(`/api/v1/schedules/${editingId}`, 'PUT', payload);
        toast.success(`Jadwal "${name}" diperbarui & dikirim ke TV Kiosk.`);
      } else {
        await apiJson('/api/v1/schedules', 'POST', payload);
        toast.success(`Jadwal "${name}" disimpan & dikirim ke TV Kiosk.`);
      }
      resetForm();
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menyimpan jadwal.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(s: ScheduleDTO) {
    const ok = await confirm({
      title: 'Hapus Jadwal Tayang?',
      message: `Jadwal "${s.name}" pada zona ${s.zone} akan dihapus dan layar TV langsung diperbarui.`,
      confirmLabel: 'Ya, Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiJson(`/api/v1/schedules/${s.id}`, 'DELETE');
      if (editingId === s.id) resetForm();
      toast.success(`Jadwal "${s.name}" dihapus.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus jadwal.');
    }
  }

  async function handleToggleActive(s: ScheduleDTO) {
    const next = !s.isActive;
    try {
      await apiJson(`/api/v1/schedules/${s.id}`, 'PATCH', { isActive: next });
      toast.success(next ? `Jadwal "${s.name}" diaktifkan & dikirim ke TV.` : `Jadwal "${s.name}" dinonaktifkan.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mengubah status jadwal.');
    }
  }

  async function handleBulkDelete(ids: string[]) {
    const ok = await confirm({
      title: 'Hapus Jadwal Terpilih?',
      message: `${ids.length} jadwal terpilih akan dihapus permanen dan layar TV terkait langsung diperbarui.`,
      confirmLabel: `Hapus (${ids.length})`,
      variant: 'danger',
    });
    if (!ok) return;
    setBulkDeleting(true);
    try {
      const res = await apiJson<{ deletedCount: number }>('/api/v1/schedules/bulk-delete', 'POST', { ids });
      if (editingId && ids.includes(editingId)) resetForm();
      sel.clearSelection();
      toast.success(`${res.deletedCount} jadwal dihapus.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus jadwal terpilih.');
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Jadwal Tayang per Zona"
        description="Atur playlist mana yang tayang di zona TV tertentu berdasarkan tanggal, hari berulang, jam, dan prioritas."
      />

      <Card>
        <CardHeader
          title={editingId ? 'Edit Jadwal Tayang' : 'Buat Jadwal Tayang Baru'}
          subtitle="Prioritas lebih tinggi akan mengalahkan jadwal prioritas rendah (demo = 50)"
          action={
            editingId && (
              <Button size="sm" onClick={resetForm}>Batal Edit</Button>
            )
          }
        />
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-3.5 min-w-0">
            <Field label="Nama Jadwal">
              <input
                type="text"
                required
                className={inputClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Promo Rabu Zona Atas"
              />
            </Field>
            <Field label="Playlist">
              <select className={inputClass} value={playlistId} onChange={(e) => setPlaylistId(e.target.value)} required>
                {playlists.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.itemCount} item)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Target TV Kiosk">
              <select
                className={inputClass}
                value={deviceId}
                onChange={(e) => {
                  const id = e.target.value;
                  setDeviceId(id);
                  const dev = devices.find((d) => d.id === id);
                  if (dev?.layoutId) {
                    const matchZones = allZones.filter((z) => z.layoutId === dev.layoutId);
                    if (matchZones.length > 0 && !matchZones.some((z) => z.id === zoneId)) {
                      setZoneId(matchZones[0].id);
                    }
                  }
                }}
              >
                <option value="">Semua TV (Broadcast)</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.layoutMode})
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Zona Layar"
              hint={
                selectedDevice
                  ? `Menampilkan zona milik layout aktif "${selectedDevice.name}" (${selectedDevice.layoutMode}).`
                  : 'Mode Broadcast: pastikan memilih zona dari layout yang dipakai TV target.'
              }
            >
              <select className={inputClass} value={zoneId} onChange={(e) => setZoneId(e.target.value)} required>
                {availableZones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.layoutCode} → {z.label} ({z.width}×{z.height})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="space-y-3.5 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Tanggal Mulai">
                <input type="date" required className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </Field>
              <Field label="Tanggal Selesai (opsional)" hint="Samakan dengan Mulai untuk 1 hari saja">
                <input type="date" className={inputClass} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </Field>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <span className="text-xs font-semibold text-[#3e4853]">Hari Berulang</span>
                <div className="flex flex-wrap gap-2 text-[11px] font-medium">
                  <button type="button" className="text-[#7267ef] hover:underline cursor-pointer" onClick={() => setDaysOfWeek([0, 1, 2, 3, 4, 5, 6])}>Semua</button>
                  <button type="button" className="text-[#7267ef] hover:underline cursor-pointer" onClick={() => setDaysOfWeek([1, 2, 3, 4, 5])}>Weekday</button>
                  <button type="button" className="text-[#7267ef] hover:underline cursor-pointer" onClick={() => setDaysOfWeek([0, 6])}>Weekend</button>
                  <button type="button" className="text-[#7267ef] hover:underline cursor-pointer" onClick={() => setDaysOfWeek([3])}>Rabu Saja</button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
                {DAY_LABELS.map((d) => {
                  const active = daysOfWeek.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => toggleDay(d.value)}
                      className={`rounded-lg border py-2 text-[11px] sm:text-xs font-semibold cursor-pointer transition ${
                        active
                          ? 'bg-[#7267ef] border-[#7267ef] text-white'
                          : 'bg-white border-[#dbe0e5] text-[#5b6b79] hover:bg-[#f8f9fa]'
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Field label="Jam Mulai">
                <input type="time" required className={inputClass} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </Field>
              <Field label="Jam Selesai">
                <input type="time" required className={inputClass} value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </Field>
              <div className="col-span-2 sm:col-span-1">
                <Field label="Prioritas (1-100)">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    className={inputClass}
                    value={priority}
                    onChange={(e) => setPriority(Number(e.target.value || 80))}
                  />
                </Field>
              </div>
            </div>

            {editingId && (
              <label className="flex items-center gap-2 text-xs font-medium text-[#3e4853] cursor-pointer">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Jadwal aktif
              </label>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="submit" variant={editingId ? 'success' : 'primary'} className="w-full sm:w-auto" disabled={saving}>
                <CalendarPlus className="h-4 w-4" />
                {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Jadwal Tayang'}
              </Button>
              {editingId && <Button type="button" onClick={resetForm}>Batal</Button>}
            </div>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Daftar Jadwal"
          subtitle={`Menampilkan ${filteredSchedules.length} dari ${schedules.length} jadwal`}
          action={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial min-w-[140px]">
                <Search className="h-3.5 w-3.5 text-[#8996a4] absolute left-2.5 top-2" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); sel.setPage(1); }}
                  placeholder="Cari jadwal / playlist..."
                  className={`${filterInputClass} w-full sm:w-44 pl-8`}
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE' | 'MISMATCH'); sel.setPage(1); }}
                className={filterInputClass}
              >
                <option value="ALL">Semua Status</option>
                <option value="ACTIVE">Aktif</option>
                <option value="INACTIVE">Nonaktif</option>
                <option value="MISMATCH">Salah Layout</option>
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
            </div>
          }
        />

        <BulkBar
          count={sel.selected.size}
          total={filteredSchedules.length}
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
          {filteredSchedules.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#8996a4]">Tidak ada jadwal yang cocok dengan filter.</div>
          ) : (
            sel.pageItems.map((s) => {
              const { dev, wrongLayout, outOfTime } = getScheduleIssues(s);
              return (
                <div key={s.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        className={`${checkboxClass} mt-1 shrink-0`}
                        checked={sel.selected.has(s.id)}
                        onChange={() => sel.toggleOne(s.id)}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-[#1c232f]">{s.name}</div>
                        <div className="text-xs text-[#6c757d]">{s.playlistName}</div>
                      </div>
                    </label>
                    <Badge tone={s.priority >= 80 ? 'success' : 'neutral'}>P{s.priority}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <Badge tone="info">{s.layoutName} • {s.zone}</Badge>
                    <Badge tone="neutral">{s.deviceName || 'Semua TV'}</Badge>
                    {!s.isActive && <Badge tone="warning">Nonaktif</Badge>}
                    {wrongLayout && <Badge tone="danger">Salah Layout (TV: {dev?.layoutMode})</Badge>}
                    {outOfTime && s.isActive && <Badge tone="warning">Di Luar Jam</Badge>}
                  </div>
                  <div className="text-xs text-[#5b6b79] flex flex-wrap justify-between gap-1">
                    <span>{s.startDate}{s.endDate ? ` s/d ${s.endDate}` : ''} ({formatDaysOfWeek(s.daysOfWeek)})</span>
                    <span className="font-mono font-semibold">{s.startTime}–{s.endTime}</span>
                  </div>
                  <div className="flex gap-1.5 pt-1">
                    <Button
                      size="sm"
                      variant={s.isActive ? 'warning' : 'success'}
                      className="flex-1"
                      onClick={() => handleToggleActive(s)}
                    >
                      {s.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {s.isActive ? 'Matikan' : 'Aktifkan'}
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => startEdit(s)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => handleDelete(s)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View (md+) */}
        <div className={tableScrollClass}>
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f8f9fa] text-[11px] font-bold uppercase text-[#5b6b79]">
              <tr>
                <th className="pl-4 pr-2 py-3 w-10">
                  <input
                    type="checkbox"
                    className={checkboxClass}
                    checked={sel.allOnPageSelected}
                    onChange={sel.toggleAllOnPage}
                    title="Pilih semua di halaman ini"
                  />
                </th>
                <th className="px-4 py-3">Jadwal &amp; Playlist</th>
                <th className="px-4 py-3">Target TV &amp; Zona</th>
                <th className="px-4 py-3">Periode &amp; Hari</th>
                <th className="px-4 py-3">Jam</th>
                <th className="px-4 py-3">Prioritas</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f5]">
              {filteredSchedules.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#8996a4]">
                    Tidak ada jadwal yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                sel.pageItems.map((s) => {
                  const { dev, wrongLayout, outOfTime } = getScheduleIssues(s);
                  return (
                    <tr key={s.id} className={`hover:bg-[#f8f9fc] ${sel.selected.has(s.id) ? 'bg-[#f6f5fe]' : ''}`}>
                      <td className="pl-4 pr-2 py-3">
                        <input
                          type="checkbox"
                          className={checkboxClass}
                          checked={sel.selected.has(s.id)}
                          onChange={() => sel.toggleOne(s.id)}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#1c232f] flex flex-wrap items-center gap-1.5">
                          <span>{s.name}</span>
                          {!s.isActive && <Badge tone="warning">OFF</Badge>}
                          {wrongLayout && <Badge tone="danger">Salah Layout ({dev?.layoutMode})</Badge>}
                          {outOfTime && s.isActive && <Badge tone="warning">Di Luar Jam</Badge>}
                        </div>
                        <div className="text-xs text-[#6c757d]">{s.playlistName}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-[#3e4853]">{s.deviceName || 'Semua TV (Broadcast)'}</div>
                        <Badge tone="info">{s.layoutName} • {s.zone}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#5b6b79]">
                        <div>{s.startDate}{s.endDate ? ` s/d ${s.endDate}` : ' (seterusnya)'}</div>
                        <div className="text-[#8996a4]">{formatDaysOfWeek(s.daysOfWeek)}</div>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono whitespace-nowrap">{s.startTime} – {s.endTime}</td>
                      <td className="px-4 py-3">
                        <Badge tone={s.priority >= 80 ? 'success' : 'neutral'}>{s.priority}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <Button
                            size="sm"
                            variant={s.isActive ? 'warning' : 'success'}
                            onClick={() => handleToggleActive(s)}
                            title={s.isActive ? 'Nonaktifkan jadwal' : 'Aktifkan jadwal'}
                          >
                            {s.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </Button>
                          <Button size="sm" variant="primary" onClick={() => startEdit(s)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => handleDelete(s)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pager page={sel.page} totalPages={sel.totalPages} total={filteredSchedules.length} onChange={sel.setPage} />
      </Card>
    </div>
  );
}
