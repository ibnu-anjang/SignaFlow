'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { HardDriveDownload, Link2, Lock, Pencil, RefreshCw, RotateCcw, Search, Trash2, Unlink } from 'lucide-react';
import { apiFetch, apiJson, ApiClientError } from '@/lib/api-client';
import { useTableSelection } from '@/lib/use-table-selection';
import { useAuthUser } from '@/components/AdminShell';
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
import type { DeviceSummaryDTO, PlaylistDTO, RemoteCommandType, ScreenLayoutDTO } from '@/types/contracts';

export default function DevicesPage() {
  const { isAdmin } = useAuthUser();
  const { toast, confirm } = useFeedback();
  const [devices, setDevices] = useState<DeviceSummaryDTO[]>([]);
  const [layouts, setLayouts] = useState<ScreenLayoutDTO[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistDTO[]>([]);
  const [claiming, setClaiming] = useState(false);

  // Form Pairing
  const [pairingCode, setPairingCode] = useState('');
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [layoutId, setLayoutId] = useState('');
  const [fallbackPlaylistId, setFallbackPlaylistId] = useState('');

  // Modal Edit TV
  const [editDev, setEditDev] = useState<DeviceSummaryDTO | null>(null);
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editLayoutId, setEditLayoutId] = useState('');
  const [editFallbackId, setEditFallbackId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'STALE' | 'OFFLINE'>('ALL');
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        (d.location || '').toLowerCase().includes(q) ||
        d.layoutMode.toLowerCase().includes(q)
      );
    });
  }, [devices, search, statusFilter]);

  const sel = useTableSelection(filteredDevices, 20);

  async function loadAll() {
    try {
      const [d, l, p] = await Promise.all([
        apiFetch<{ items: DeviceSummaryDTO[] }>('/api/v1/devices'),
        apiFetch<{ items: ScreenLayoutDTO[] }>('/api/v1/layouts'),
        apiFetch<{ items: PlaylistDTO[] }>('/api/v1/playlists'),
      ]);
      setDevices(d.items);
      setLayouts(l.items);
      setPlaylists(p.items);
      if (!layoutId && l.items[0]) setLayoutId(l.items[0].id);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat perangkat.');
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setClaiming(true);
    try {
      const res = await apiJson<{ device: DeviceSummaryDTO }>('/api/v1/devices/pair', 'POST', {
        pairingCode: pairingCode.trim(),
        name: name.trim(),
        location: location.trim() || undefined,
        layoutId,
        fallbackPlaylistId: fallbackPlaylistId || null,
      });
      setPairingCode('');
      setName('');
      setLocation('');
      toast.success(`TV "${res.device.name}" berhasil terpasang dan mulai sinkronisasi.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Gagal pairing.');
    } finally {
      setClaiming(false);
    }
  }

  async function handleChangeLayout(deviceId: string, newLayoutId: string) {
    try {
      await apiJson(`/api/v1/devices/${deviceId}`, 'PATCH', { layoutId: newLayoutId });
      toast.success('Layout TV diperbarui & sinyal SSE dikirim.');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mengubah layout.');
    }
  }

  function openEdit(d: DeviceSummaryDTO) {
    setEditDev(d);
    setEditName(d.name);
    setEditLocation(d.location || '');
    setEditLayoutId(d.layoutId || layouts[0]?.id || '');
    setEditFallbackId(d.fallbackPlaylistId || '');
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editDev) return;
    setSavingEdit(true);
    try {
      await apiJson(`/api/v1/devices/${editDev.id}`, 'PATCH', {
        name: editName.trim(),
        location: editLocation.trim() || null,
        layoutId: editLayoutId || undefined,
        fallbackPlaylistId: editFallbackId || null,
      });
      toast.success(`Data TV "${editName.trim()}" diperbarui.`);
      setEditDev(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memperbarui TV.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleCommand(d: DeviceSummaryDTO, command: RemoteCommandType) {
    if (command === 'UNPAIR_DEVICE') {
      const ok = await confirm({
        title: 'Putuskan Pairing TV?',
        message: `TV "${d.name}" akan diputus dan kembali menampilkan kode pairing 6 digit.`,
        confirmLabel: 'Ya, Unpair',
        variant: 'warning',
      });
      if (!ok) return;
    } else if (command === 'CLEAR_CACHE') {
      const ok = await confirm({
        title: 'Reset Cache Lokal TV?',
        message: `Semua file media lokal di "${d.name}" akan dihapus lalu diunduh ulang dari server.`,
        confirmLabel: 'Reset Cache',
        variant: 'primary',
      });
      if (!ok) return;
    }
    try {
      await apiJson(`/api/v1/devices/${d.id}/command`, 'POST', { command });
      toast.success(`Perintah ${command} dikirim ke "${d.name}".`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Gagal mengirim perintah.');
    }
  }

  async function handleDeleteDevice(d: DeviceSummaryDTO) {
    const ok = await confirm({
      title: 'Hapus TV Permanen?',
      message: `Perangkat "${d.name}" beserta seluruh log riwayatnya akan dihapus permanen dari database.`,
      confirmLabel: 'Ya, Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiJson(`/api/v1/devices/${d.id}`, 'DELETE');
      toast.success(`Perangkat "${d.name}" dihapus permanen.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Gagal menghapus TV.');
    }
  }

  async function handleBulkDelete(ids: string[]) {
    const ok = await confirm({
      title: 'Hapus TV Terpilih?',
      message: `${ids.length} perangkat TV beserta seluruh log riwayatnya akan dihapus permanen.`,
      confirmLabel: `Hapus (${ids.length})`,
      variant: 'danger',
    });
    if (!ok) return;
    setBulkDeleting(true);
    try {
      const res = await apiJson<{ deletedCount: number }>('/api/v1/devices/bulk-delete', 'POST', { ids });
      sel.clearSelection();
      toast.success(`${res.deletedCount} perangkat TV dihapus.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus perangkat.');
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Perangkat TV Kiosk & Pairing 6 Digit"
        description="Pasangkan TV baru (Web Kiosk atau Windows .exe), edit info perangkat, dan kendalikan layout secara real-time."
        actions={
          <Button onClick={loadAll}>
            <RefreshCw className="h-4 w-4" />
            Refresh Status
          </Button>
        }
      />

      <Card>
        <CardHeader title="Pasangkan TV Baru" subtitle="Masukkan kode 6 digit yang tampil di layar TV Kiosk" />
        <form onSubmit={handleClaim} className="p-4 sm:p-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-3.5 min-w-0">
            <Field label="Kode Pairing 6 Digit">
              <input
                type="text"
                maxLength={6}
                required
                className={`${inputClass} font-mono text-lg tracking-widest`}
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value)}
                placeholder="123456"
              />
            </Field>
            <Field label="Nama Perangkat TV">
              <input
                type="text"
                required
                className={inputClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="TV Lobby Utama"
              />
            </Field>
            <Field label="Lokasi (opsional)">
              <input
                type="text"
                className={inputClass}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Driving Range Lt. 1"
              />
            </Field>
          </div>

          <div className="space-y-3.5 min-w-0">
            <Field label="Layout Layar TV">
              <select className={inputClass} value={layoutId} onChange={(e) => setLayoutId(e.target.value)} required>
                {layouts.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.canvasWidth}×{l.canvasHeight} • {l.zones.length} zona)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Playlist Cadangan (Fallback)">
              <select className={inputClass} value={fallbackPlaylistId} onChange={(e) => setFallbackPlaylistId(e.target.value)}>
                <option value="">(Tanpa Fallback)</option>
                {playlists.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </Field>
            <div className="pt-1">
              <Button type="submit" variant="primary" className="w-full sm:w-auto" disabled={claiming}>
                <Link2 className="h-4 w-4" />
                {claiming ? 'Menyambungkan...' : 'Klaim Kode & Pasang TV'}
              </Button>
            </div>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Daftar TV Kiosk"
          subtitle={`Menampilkan ${filteredDevices.length} dari ${devices.length} perangkat`}
          action={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial min-w-[140px]">
                <Search className="h-3.5 w-3.5 text-[#8996a4] absolute left-2.5 top-2" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); sel.setPage(1); }}
                  placeholder="Cari nama / lokasi..."
                  className={`${filterInputClass} w-full sm:w-44 pl-8`}
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value as 'ALL' | 'ONLINE' | 'STALE' | 'OFFLINE'); sel.setPage(1); }}
                className={filterInputClass}
              >
                <option value="ALL">Semua Status</option>
                <option value="ONLINE">ONLINE</option>
                <option value="STALE">STALE</option>
                <option value="OFFLINE">OFFLINE</option>
              </select>
            </div>
          }
        />

        {isAdmin && (
          <BulkBar
            count={sel.selected.size}
            total={filteredDevices.length}
            onSelectAll={sel.selectAllFiltered}
            onClear={sel.clearSelection}
            onDelete={() => handleBulkDelete(sel.selectedIds)}
            deleting={bulkDeleting}
          />
        )}

        {/* Mobile Card View (< md) */}
        <div className="md:hidden divide-y divide-[#edf0f5] max-h-[65vh] overflow-y-auto">
          {isAdmin && sel.pageItems.length > 0 && (
            <div className="px-4 py-2 bg-[#f8f9fa] text-xs text-[#5b6b79]">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" className={checkboxClass} checked={sel.allOnPageSelected} onChange={sel.toggleAllOnPage} />
                Pilih semua di halaman ({sel.pageItems.length})
              </label>
            </div>
          )}
          {filteredDevices.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#8996a4]">Tidak ada TV yang cocok.</div>
          ) : (
            sel.pageItems.map((d) => (
              <div key={d.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                    {isAdmin && (
                      <input
                        type="checkbox"
                        className={`${checkboxClass} mt-1 shrink-0`}
                        checked={sel.selected.has(d.id)}
                        onChange={() => sel.toggleOne(d.id)}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#1c232f] truncate">{d.name}</div>
                      <div className="text-xs text-[#6c757d]">{d.location || 'Tanpa lokasi'}</div>
                    </div>
                  </label>
                  <Badge tone={d.status === 'ONLINE' ? 'success' : d.status === 'UNPAIRED' ? 'warning' : 'danger'}>
                    {d.status}
                  </Badge>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#6c757d] mb-1">Layout Aktif</label>
                  <select
                    className={inputClass}
                    value={d.layoutId || ''}
                    onChange={(e) => handleChangeLayout(d.id, e.target.value)}
                  >
                    {layouts.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.canvasWidth}×{l.canvasHeight})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={() => openEdit(d)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button size="sm" onClick={() => handleCommand(d, 'SYNC_MANIFEST')}>
                    <RefreshCw className="h-3.5 w-3.5" /> Sync
                  </Button>
                  <Button size="sm" onClick={() => handleCommand(d, 'RELOAD_PLAYER')}>
                    <RotateCcw className="h-3.5 w-3.5" /> Reload
                  </Button>
                  {isAdmin ? (
                    <>
                      <Button size="sm" onClick={() => handleCommand(d, 'CLEAR_CACHE')}>
                        <HardDriveDownload className="h-3.5 w-3.5" /> Cache
                      </Button>
                      <Button size="sm" variant="warning" onClick={() => handleCommand(d, 'UNPAIR_DEVICE')}>
                        <Unlink className="h-3.5 w-3.5" /> Unpair
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleDeleteDevice(d)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#dbe0e5] bg-[#f8f9fa] px-2 py-1 text-[11px] text-[#8996a4]">
                      <Lock className="h-3 w-3" /> Admin
                    </span>
                  )}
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
                {isAdmin && (
                  <th className="pl-4 pr-2 py-3 w-10">
                    <input type="checkbox" className={checkboxClass} checked={sel.allOnPageSelected} onChange={sel.toggleAllOnPage} />
                  </th>
                )}
                <th className="px-4 py-3">Nama &amp; Lokasi</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Layout Aktif (Ganti Real-Time)</th>
                <th className="px-4 py-3 text-right">Perintah &amp; Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f5]">
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="px-4 py-8 text-center text-[#8996a4]">Tidak ada TV yang cocok.</td>
                </tr>
              ) : (
                sel.pageItems.map((d) => (
                  <tr key={d.id} className={`hover:bg-[#f8f9fc] ${sel.selected.has(d.id) ? 'bg-[#f6f5fe]' : ''}`}>
                    {isAdmin && (
                      <td className="pl-4 pr-2 py-3">
                        <input type="checkbox" className={checkboxClass} checked={sel.selected.has(d.id)} onChange={() => sel.toggleOne(d.id)} />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1c232f]">{d.name}</div>
                      <div className="text-xs text-[#6c757d]">
                        {d.location || '-'}
                        {d.freeStorageMb !== null ? ` • Sisa disk ${(d.freeStorageMb / 1024).toFixed(1)} GB` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={d.status === 'ONLINE' ? 'success' : d.status === 'UNPAIRED' ? 'warning' : 'danger'}>
                        {d.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="rounded-lg border border-[#dbe0e5] bg-white px-2.5 py-1.5 text-xs max-w-[240px]"
                        value={d.layoutId || ''}
                        onChange={(e) => handleChangeLayout(d.id, e.target.value)}
                      >
                        {layouts.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name} ({l.canvasWidth}×{l.canvasHeight})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap gap-1.5 justify-end">
                        <Button size="sm" onClick={() => openEdit(d)} title="Edit nama/lokasi/fallback TV">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" onClick={() => handleCommand(d, 'SYNC_MANIFEST')}>
                          <RefreshCw className="h-3.5 w-3.5" /> Sync
                        </Button>
                        <Button size="sm" onClick={() => handleCommand(d, 'RELOAD_PLAYER')}>
                          <RotateCcw className="h-3.5 w-3.5" /> Reload
                        </Button>
                        {isAdmin ? (
                          <>
                            <Button size="sm" title="Reset cache lokal & download ulang" onClick={() => handleCommand(d, 'CLEAR_CACHE')}>
                              <HardDriveDownload className="h-3.5 w-3.5" /> Cache
                            </Button>
                            <Button size="sm" variant="warning" onClick={() => handleCommand(d, 'UNPAIR_DEVICE')}>
                              <Unlink className="h-3.5 w-3.5" /> Unpair
                            </Button>
                            <Button size="sm" variant="danger" title="Hapus TV permanen" onClick={() => handleDeleteDevice(d)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        ) : (
                          <span
                            title="Unpair, Cache & Hapus TV dikunci khusus ADMIN"
                            className="inline-flex items-center gap-1 rounded-md border border-[#dbe0e5] bg-[#f8f9fa] px-2 py-1 text-[11px] text-[#8996a4]"
                          >
                            <Lock className="h-3 w-3" /> Admin
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pager page={sel.page} totalPages={sel.totalPages} total={filteredDevices.length} onChange={sel.setPage} />
      </Card>

      {/* MODAL EDIT TV */}
      {editDev && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#131920]/60 p-4">
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl bg-white border border-[#e5e9f2] shadow-2xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#1c232f]">Edit Info Perangkat TV</h3>
            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <Field label="Nama Perangkat">
                <input type="text" required className={inputClass} value={editName} onChange={(e) => setEditName(e.target.value)} />
              </Field>
              <Field label="Lokasi">
                <input type="text" className={inputClass} value={editLocation} onChange={(e) => setEditLocation(e.target.value)} />
              </Field>
              <Field label="Layout Layar">
                <select className={inputClass} value={editLayoutId} onChange={(e) => setEditLayoutId(e.target.value)}>
                  {layouts.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.canvasWidth}×{l.canvasHeight})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Playlist Cadangan (Fallback)">
                <select className={inputClass} value={editFallbackId} onChange={(e) => setEditFallbackId(e.target.value)}>
                  <option value="">(Tanpa Fallback)</option>
                  {playlists.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" onClick={() => setEditDev(null)}>Batal</Button>
                <Button type="submit" variant="primary" disabled={savingEdit}>
                  {savingEdit ? 'Menyimpan...' : 'Simpan'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
