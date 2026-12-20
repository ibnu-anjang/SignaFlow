'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarPlus, Eye, EyeOff, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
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
  tableScrollClass,
} from '@/components/ui/primitives';
import { MediaPreviewModal } from '@/components/ui/MediaPreviewModal';
import { ZoneMiniIcon, ZoneVisualPicker } from '@/components/ui/ZoneVisualPicker';
import type { DeviceSummaryDTO, MediaAssetDTO, PlaylistDTO, ScheduleDTO, ScreenLayoutDTO } from '@/types/contracts';

export default function SchedulesPage() {
  const { toast, confirm } = useFeedback();
  const [schedules, setSchedules] = useState<ScheduleDTO[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistDTO[]>([]);
  const [devices, setDevices] = useState<DeviceSummaryDTO[]>([]);
  const [layouts, setLayouts] = useState<ScreenLayoutDTO[]>([]);
  const [saving, setSaving] = useState(false);

  // Pop-up Modal Buat / Edit Jadwal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [playlistId, setPlaylistId] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [zoneId, setZoneId] = useState('');
  const [startDate, setStartDate] = useState(formatLocalYmd());
  const [endDate, setEndDate] = useState('');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [startTime, setStartTime] = useState('00:00');
  const [endTime, setEndTime] = useState('23:59');
  const [queueOrder, setQueueOrder] = useState(1);
  const [isActive, setIsActive] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'INACTIVE' | 'MISMATCH' | 'ALL'>('ACTIVE');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [previewBundle, setPreviewBundle] = useState<{ title: string; assets: MediaAssetDTO[] } | null>(null);

  function openPlaylistPreview(s: ScheduleDTO) {
    const pl = playlists.find((p) => p.id === s.playlistId);
    const assets = (pl?.items || []).map((i) => i.mediaAsset);
    if (assets.length === 0) {
      toast.info(`Playlist "${s.playlistName}" belum memiliki media.`);
      return;
    }
    setPreviewBundle({ title: `${s.name} (${s.playlistName})`, assets });
  }

  const layoutMap = useMemo(() => {
    const map = new Map<string, ScreenLayoutDTO>();
    for (const l of layouts) map.set(l.id, l);
    return map;
  }, [layouts]);

  const selectedDevice = devices.find((d) => d.id === deviceId) || null;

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

  const statusCounts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let mismatch = 0;
    for (const s of schedules) {
      if (s.isActive) active++;
      else inactive++;
      if (getScheduleIssues(s).wrongLayout) mismatch++;
    }
    return { active, inactive, mismatch, all: schedules.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedules, devices]);

  const filteredWithoutZone = useMemo(() => {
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

  const availableZoneTabs = useMemo(() => {
    const map = new Map<string, { zoneId: string; layoutId: string; layoutName: string; zoneName: string; count: number }>();
    for (const s of filteredWithoutZone) {
      const existing = map.get(s.zoneId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(s.zoneId, {
          zoneId: s.zoneId,
          layoutId: s.layoutId,
          layoutName: s.layoutName,
          zoneName: s.zone,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [filteredWithoutZone]);

  const filteredSchedules = useMemo(() => {
    if (zoneFilter === 'ALL') return filteredWithoutZone;
    return filteredWithoutZone.filter((s) => s.zoneId === zoneFilter);
  }, [filteredWithoutZone, zoneFilter]);

  const groupedByZone = useMemo(() => {
    const map = new Map<
      string,
      { zoneId: string; layoutId: string; layoutName: string; zoneName: string; items: ScheduleDTO[] }
    >();
    for (const s of filteredSchedules) {
      let group = map.get(s.zoneId);
      if (!group) {
        group = {
          zoneId: s.zoneId,
          layoutId: s.layoutId,
          layoutName: s.layoutName,
          zoneName: s.zone,
          items: [],
        };
        map.set(s.zoneId, group);
      }
      group.items.push(s);
    }
    for (const g of map.values()) {
      g.items.sort((a, b) => (a.queueOrder ?? 1) - (b.queueOrder ?? 1) || a.name.localeCompare(b.name));
    }
    return Array.from(map.values());
  }, [filteredSchedules]);

  const sel = useTableSelection(filteredSchedules, 200);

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

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setName('');
    setDeviceId('');
    setStartDate(formatLocalYmd());
    setEndDate('');
    setDaysOfWeek([0, 1, 2, 3, 4, 5, 6]);
    setStartTime('00:00');
    setEndTime('23:59');
    setQueueOrder(schedules.length + 1);
    setIsActive(true);
  }

  function openCreate(presetZoneId?: string) {
    setEditingId(null);
    setName('');
    setPlaylistId(playlists[0]?.id || '');
    const firstDev = devices[0];
    setDeviceId(firstDev?.id || '');
    const devLayout = layouts.find((l) => l.id === firstDev?.layoutId) || layouts[0];
    const targetZone = presetZoneId || devLayout?.zones[0]?.id || '';
    setZoneId(targetZone);
    setStartDate(formatLocalYmd());
    setEndDate('');
    setDaysOfWeek([0, 1, 2, 3, 4, 5, 6]);
    setStartTime('00:00');
    setEndTime('23:59');
    const sameZoneCount = schedules.filter((x) => x.zoneId === targetZone).length;
    setQueueOrder(sameZoneCount + 1);
    setIsActive(true);
    setModalOpen(true);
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
    setQueueOrder(s.queueOrder || 1);
    setIsActive(s.isActive);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (daysOfWeek.length === 0) {
      toast.warning('Pilih minimal 1 hari tayang.');
      return;
    }
    if (!zoneId) {
      toast.warning('Pilih zona layar terlebih dahulu.');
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
      queueOrder,
      priority: 50,
      isActive,
    };
    try {
      if (editingId) {
        await apiJson(`/api/v1/schedules/${editingId}`, 'PUT', payload);
        toast.success(`Jadwal "${name}" diperbarui & dikirim ke TV Kiosk.`);
      } else {
        await apiJson('/api/v1/schedules', 'POST', payload);
        toast.success(`Jadwal "${name}" masuk Urutan Antri #${queueOrder} & dikirim ke TV.`);
      }
      closeModal();
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menyimpan jadwal.');
    } finally {
      setSaving(false);
    }
  }

  async function handleMoveQueueInZone(zoneItems: ScheduleDTO[], s: ScheduleDTO, dir: -1 | 1) {
    const idx = zoneItems.findIndex((x) => x.id === s.id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= zoneItems.length) return;
    const copy = [...zoneItems];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    const nextOrderMap = new Map<string, number>(copy.map((item, i) => [item.id, i + 1]));
    setSchedules((prev) =>
      prev.map((item) => (nextOrderMap.has(item.id) ? { ...item, queueOrder: nextOrderMap.get(item.id)! } : item)),
    );
    setReordering(true);
    try {
      await apiJson('/api/v1/schedules/reorder', 'PATCH', {
        orderedIds: copy.map((x) => x.id),
      });
      toast.success(`Antrian "${s.name}" di zona ${s.zone} diubah ke #${target + 1} & disinkron ke TV.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mengubah urutan antri.');
      await loadAll();
    } finally {
      setReordering(false);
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
      if (editingId === s.id) closeModal();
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
      if (editingId && ids.includes(editingId)) closeModal();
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
        title="Jadwal & Antrian Tayang"
        description="Jadwal aktif di zona & jam yang sama akan diputar bergantian mengikuti Urutan Antri (#1 → #2 → #3)."
        actions={
          <Button variant="primary" onClick={() => openCreate()}>
            <Plus className="h-4 w-4" />
            Buat Jadwal Baru
          </Button>
        }
      />

      {/* DAFTAR JADWAL DIKELOMPOKKAN PER ZONA */}
      <Card>
        <CardHeader
          title="Antrian Jadwal per Zona"
          subtitle={`Menampilkan ${filteredSchedules.length} dari ${schedules.length} jadwal • Setiap zona punya urutan #1 → #2 → #3 sendiri`}
          action={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="inline-flex rounded-lg border border-[#dbe0e5] bg-[#f8f9fa] p-0.5 text-xs">
                {(
                  [
                    { key: 'ACTIVE', label: `Aktif (${statusCounts.active})` },
                    { key: 'INACTIVE', label: `Nonaktif (${statusCounts.inactive})` },
                    ...(statusCounts.mismatch > 0 ? [{ key: 'MISMATCH', label: `Salah Layout (${statusCounts.mismatch})` }] : []),
                    { key: 'ALL', label: `Semua (${statusCounts.all})` },
                  ] as Array<{ key: 'ACTIVE' | 'INACTIVE' | 'MISMATCH' | 'ALL'; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => { setStatusFilter(tab.key); setZoneFilter('ALL'); }}
                    className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                      statusFilter === tab.key
                        ? 'bg-[#7267ef] text-white shadow-xs'
                        : 'text-[#5b6b79] hover:text-[#1c232f]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="relative flex-1 sm:flex-initial min-w-[140px]">
                <Search className="h-3.5 w-3.5 text-[#8996a4] absolute left-2.5 top-2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari jadwal / playlist..."
                  className={`${filterInputClass} w-full sm:w-44 pl-8`}
                />
              </div>
              <select
                value={deviceFilter}
                onChange={(e) => setDeviceFilter(e.target.value)}
                className={`${filterInputClass} max-w-[155px]`}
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

        {/* Horizontal Zone Pill Tabs (Touch-Friendly) */}
        {availableZoneTabs.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto border-b border-[#edf0f5] bg-[#fafbfc] px-4 py-2.5">
            <button
              type="button"
              onClick={() => setZoneFilter('ALL')}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                zoneFilter === 'ALL'
                  ? 'bg-[#1c232f] text-white'
                  : 'bg-white border border-[#dbe0e5] text-[#5b6b79] hover:border-[#7267ef]'
              }`}
            >
              Semua Zona ({filteredWithoutZone.length})
            </button>
            {availableZoneTabs.map((zt) => (
              <button
                key={zt.zoneId}
                type="button"
                onClick={() => setZoneFilter(zt.zoneId)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  zoneFilter === zt.zoneId
                    ? 'bg-[#7267ef] text-white'
                    : 'bg-white border border-[#dbe0e5] text-[#3e4853] hover:border-[#7267ef]'
                }`}
              >
                <ZoneMiniIcon layout={layoutMap.get(zt.layoutId)} activeZoneId={zt.zoneId} size={16} />
                <span>{zt.layoutName} • {zt.zoneName}</span>
                <span className={`rounded-full px-1.5 py-0.2 text-[10px] ${zoneFilter === zt.zoneId ? 'bg-white/20 text-white' : 'bg-[#edf0f5] text-[#5b6b79]'}`}>
                  {zt.count}
                </span>
              </button>
            ))}
          </div>
        )}

        <BulkBar
          count={sel.selected.size}
          total={filteredSchedules.length}
          onSelectAll={sel.selectAllFiltered}
          onClear={sel.clearSelection}
          onDelete={() => handleBulkDelete(sel.selectedIds)}
          deleting={bulkDeleting}
        />

        {groupedByZone.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#8996a4]">
            Tidak ada jadwal yang cocok dengan filter ini.
          </div>
        ) : (
          <div className="divide-y divide-[#e5e9f2]">
            {groupedByZone.map((group) => (
              <div key={group.zoneId} className="bg-white">
                {/* Zone Group Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#f8f9fc] px-4 py-3 border-b border-[#edf0f5]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ZoneMiniIcon layout={layoutMap.get(group.layoutId)} activeZoneId={group.zoneId} size={30} />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1c232f] truncate">
                        {group.zoneName}
                        <span className="ml-2 text-xs font-normal text-[#6c757d]">({group.layoutName})</span>
                      </div>
                      <div className="text-[11px] text-[#5b6b79]">
                        {group.items.length} jadwal dalam antrian zona ini
                      </div>
                    </div>
                  </div>
                  <Button size="sm" onClick={() => openCreate(group.zoneId)}>
                    <Plus className="h-3.5 w-3.5" />
                    Tambah ke Zona Ini
                  </Button>
                </div>

                {/* Mobile Cards for this Zone (< md) */}
                <div className="md:hidden divide-y divide-[#edf0f5]">
                  {group.items.map((s, idx) => {
                    const { dev, wrongLayout, outOfTime } = getScheduleIssues(s);
                    const isPlayingNow = s.isActive && !wrongLayout && !outOfTime;
                    return (
                      <div key={s.id} className="p-4 space-y-2.5">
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
                              <button
                                type="button"
                                onClick={() => openPlaylistPreview(s)}
                                className="text-xs text-[#7267ef] hover:underline inline-flex items-center gap-1 mt-0.5 cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" /> Preview: {s.playlistName}
                              </button>
                            </div>
                          </label>
                          <Badge tone="primary">Antri #{idx + 1}</Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          {isPlayingNow && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#e8faf0] text-[#0f8a48] border border-[#b7f0cf] px-2 py-0.5 text-[11px] font-semibold">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#17c666] animate-pulse" />
                              Sedang Tayang
                            </span>
                          )}
                          <Badge tone="neutral">{s.deviceName || 'Semua TV'}</Badge>
                          {!s.isActive && <Badge tone="warning">Nonaktif</Badge>}
                          {wrongLayout && <Badge tone="danger">Salah Layout (TV: {dev?.layoutMode})</Badge>}
                          {outOfTime && s.isActive && <Badge tone="warning">Di Luar Jam</Badge>}
                        </div>

                        <div className="text-xs text-[#5b6b79] flex flex-wrap justify-between gap-1">
                          <span>{s.startDate}{s.endDate ? ` s/d ${s.endDate}` : ''} ({formatDaysOfWeek(s.daysOfWeek)})</span>
                          <span className="font-mono font-semibold text-[#1c232f]">{s.startTime}–{s.endTime}</span>
                        </div>

                        <div className="flex gap-1.5 pt-1">
                          <Button
                            size="sm"
                            className="min-h-[38px] min-w-[38px]"
                            onClick={() => handleMoveQueueInZone(group.items, s, -1)}
                            disabled={reordering || idx === 0}
                            title="Naikkan urutan di zona ini"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            className="min-h-[38px] min-w-[38px]"
                            onClick={() => handleMoveQueueInZone(group.items, s, 1)}
                            disabled={reordering || idx === group.items.length - 1}
                            title="Turunkan urutan di zona ini"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant={s.isActive ? 'warning' : 'success'}
                            className="flex-1 min-h-[38px]"
                            onClick={() => handleToggleActive(s)}
                          >
                            {s.isActive ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            {s.isActive ? 'Matikan' : 'Aktifkan'}
                          </Button>
                          <Button size="sm" variant="primary" className="min-h-[38px]" onClick={() => startEdit(s)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="danger" className="min-h-[38px]" onClick={() => handleDelete(s)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table for this Zone (md+) */}
                <div className={tableScrollClass}>
                  <table className="w-full text-left text-sm">
                    <thead className="bg-white text-[11px] font-bold uppercase text-[#8996a4] border-b border-[#edf0f5]">
                      <tr>
                        <th className="pl-4 pr-2 py-2.5 w-10"></th>
                        <th className="px-3 py-2.5 w-32">Urutan Zona</th>
                        <th className="px-4 py-2.5">Jadwal &amp; Playlist</th>
                        <th className="px-4 py-2.5">Target TV &amp; Status</th>
                        <th className="px-4 py-2.5">Periode &amp; Jam</th>
                        <th className="px-4 py-2.5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#edf0f5]">
                      {group.items.map((s, idx) => {
                        const { dev, wrongLayout, outOfTime } = getScheduleIssues(s);
                        const isPlayingNow = s.isActive && !wrongLayout && !outOfTime;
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
                            <td className="px-3 py-3 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <Badge tone="primary">#{idx + 1}</Badge>
                                <button
                                  type="button"
                                  disabled={reordering || idx === 0}
                                  onClick={() => handleMoveQueueInZone(group.items, s, -1)}
                                  className="p-1 rounded hover:bg-[#edf0f5] text-[#5b6b79] cursor-pointer disabled:opacity-30"
                                  title="Geser naik antrian di zona ini"
                                >
                                  <ArrowUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={reordering || idx === group.items.length - 1}
                                  onClick={() => handleMoveQueueInZone(group.items, s, 1)}
                                  className="p-1 rounded hover:bg-[#edf0f5] text-[#5b6b79] cursor-pointer disabled:opacity-30"
                                  title="Geser turun antrian di zona ini"
                                >
                                  <ArrowDown className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-[#1c232f]">{s.name}</div>
                              <button
                                type="button"
                                onClick={() => openPlaylistPreview(s)}
                                className="text-xs text-[#7267ef] hover:underline inline-flex items-center gap-1 mt-0.5 cursor-pointer"
                                title="Klik untuk preview media dalam playlist ini"
                              >
                                <Eye className="h-3 w-3" /> {s.playlistName}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div className="font-medium text-[#3e4853] mb-1">{s.deviceName || 'Semua TV (Broadcast)'}</div>
                              <div className="flex flex-wrap gap-1">
                                {isPlayingNow && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#e8faf0] text-[#0f8a48] border border-[#b7f0cf] px-2 py-0.5 text-[11px] font-semibold">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#17c666] animate-pulse" />
                                    Sedang Tayang
                                  </span>
                                )}
                                {!s.isActive && <Badge tone="warning">Nonaktif</Badge>}
                                {wrongLayout && <Badge tone="danger">Salah Layout ({dev?.layoutMode})</Badge>}
                                {outOfTime && s.isActive && <Badge tone="warning">Di Luar Jam</Badge>}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs text-[#5b6b79]">
                              <div className="font-mono font-semibold text-[#1c232f]">{s.startTime} – {s.endTime}</div>
                              <div>{s.startDate}{s.endDate ? ` s/d ${s.endDate}` : ''} • {formatDaysOfWeek(s.daysOfWeek)}</div>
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
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* POP-UP MODAL BUAT / EDIT JADWAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#131920]/60 p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-[#e5e9f2] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#edf0f5] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#1c232f]">{editingId ? 'Edit Jadwal Tayang' : 'Buat Jadwal Tayang Baru'}</h3>
                <p className="text-xs text-[#6c757d]">Jadwal di zona &amp; jam sama akan diputar bergantian sesuai Urutan Antri</p>
              </div>
              <button onClick={closeModal} className="p-1 text-[#8996a4] hover:text-[#1c232f] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
              </div>

              <Field label="Target TV Kiosk">
                <select
                  className={inputClass}
                  value={deviceId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setDeviceId(id);
                    const dev = devices.find((d) => d.id === id);
                    if (dev?.layoutId) {
                      const devLayout = layouts.find((l) => l.id === dev.layoutId);
                      if (devLayout?.zones[0]?.id) setZoneId(devLayout.zones[0].id);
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
                label="Target Zona Layar (Klik Icon)"
                hint={
                  selectedDevice
                    ? `Menampilkan zona milik layout aktif "${selectedDevice.name}" (${selectedDevice.layoutMode}).`
                    : 'Mode Broadcast: pilih zona dari layout yang dipakai TV target.'
                }
              >
                <ZoneVisualPicker
                  layouts={layouts}
                  value={zoneId}
                  filterLayoutId={selectedDevice?.layoutId || null}
                  onChange={setZoneId}
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Tanggal Mulai">
                  <input type="date" required className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </Field>
                <Field label="Tanggal Selesai (opsional)">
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

              {editingId && (
                <label className="flex items-center gap-2 text-xs font-medium text-[#3e4853] cursor-pointer">
                  <input type="checkbox" className={checkboxClass} checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                  Jadwal aktif
                </label>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#edf0f5]">
                <Button type="button" onClick={closeModal}>Batal</Button>
                <Button type="submit" variant={editingId ? 'success' : 'primary'} disabled={saving}>
                  <CalendarPlus className="h-4 w-4" />
                  {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Jadwal'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewBundle && (
        <MediaPreviewModal
          assets={previewBundle.assets}
          title={previewBundle.title}
          onClose={() => setPreviewBundle(null)}
        />
      )}
    </div>
  );
}
