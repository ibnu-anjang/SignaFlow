'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, Lock, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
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
import type { MediaAssetDTO, PlaylistDTO, TransitionType } from '@/types/contracts';

interface DraftItem {
  mediaAssetId: string;
  title: string;
  durationSeconds: number;
  transition: TransitionType;
}

export default function PlaylistsPage() {
  const { isAdmin } = useAuthUser();
  const { toast, confirm } = useFeedback();
  const [playlists, setPlaylists] = useState<PlaylistDTO[]>([]);
  const [mediaList, setMediaList] = useState<MediaAssetDTO[]>([]);
  const [detail, setDetail] = useState<PlaylistDTO | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const filteredPlaylists = useMemo(() => {
    const q = search.trim().toLowerCase();
    return playlists.filter((p) => {
      if (statusFilter === 'ACTIVE' && !p.isActive) return false;
      if (statusFilter === 'INACTIVE' && p.isActive) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
    });
  }, [playlists, search, statusFilter]);

  const sel = useTableSelection(filteredPlaylists, 20);

  async function loadAll() {
    try {
      const [p, m] = await Promise.all([
        apiFetch<{ items: PlaylistDTO[] }>('/api/v1/playlists'),
        apiFetch<{ items: MediaAssetDTO[] }>('/api/v1/media'),
      ]);
      setPlaylists(p.items);
      setMediaList(m.items);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat playlist.');
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addMediaToDraft(m: MediaAssetDTO) {
    setDraftItems((prev) => [
      ...prev,
      {
        mediaAssetId: m.id,
        title: m.title,
        durationSeconds: m.durationSeconds || 10,
        transition: 'CROSSFADE',
      },
    ]);
  }

  function moveDraft(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= draftItems.length) return;
    setDraftItems((prev) => {
      const copy = [...prev];
      const [row] = copy.splice(idx, 1);
      copy.splice(target, 0, row);
      return copy;
    });
  }

  function resetForm() {
    setEditingId(null);
    setName('');
    setDescription('');
    setIsActive(true);
    setDraftItems([]);
  }

  function startEdit(p: PlaylistDTO) {
    setEditingId(p.id);
    setName(p.name);
    setDescription(p.description || '');
    setIsActive(p.isActive);
    setDraftItems(
      p.items.map((it) => ({
        mediaAssetId: it.mediaAsset.id,
        title: it.mediaAsset.title,
        durationSeconds: it.durationSeconds,
        transition: it.transition,
      })),
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (draftItems.length === 0) {
      toast.warning('Pilih minimal 1 media untuk dimasukkan ke playlist.');
      return;
    }
    setSaving(true);
    const payload = {
      name,
      description: description || null,
      isActive,
      items: draftItems.map((it, idx) => ({
        mediaAssetId: it.mediaAssetId,
        sortOrder: idx,
        durationSeconds: it.durationSeconds,
        transition: it.transition,
      })),
    };
    try {
      if (editingId) {
        await apiJson(`/api/v1/playlists/${editingId}`, 'PUT', payload);
        toast.success(`Playlist "${name}" diperbarui (versi naik & sinyal SSE dikirim ke TV).`);
      } else {
        await apiJson('/api/v1/playlists', 'POST', payload);
        toast.success(`Playlist "${name}" berhasil dibuat.`);
      }
      resetForm();
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menyimpan playlist.');
    } finally {
      setSaving(false);
    }
  }

  async function viewDetail(id: string) {
    try {
      const res = await apiFetch<{ playlist: PlaylistDTO }>(`/api/v1/playlists/${id}`);
      setDetail(res.playlist);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat detail.');
    }
  }

  async function handleDelete(p: PlaylistDTO) {
    const ok = await confirm({
      title: 'Hapus Playlist?',
      message: `Playlist "${p.name}" akan dihapus permanen beserta jadwal yang terhubung (media asli tetap aman).`,
      confirmLabel: 'Ya, Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiJson(`/api/v1/playlists/${p.id}`, 'DELETE');
      if (detail?.id === p.id) setDetail(null);
      if (editingId === p.id) resetForm();
      toast.success(`Playlist "${p.name}" dihapus.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Gagal menghapus.');
    }
  }

  async function handleBulkDelete(ids: string[]) {
    const ok = await confirm({
      title: 'Hapus Playlist Terpilih?',
      message: `${ids.length} playlist beserta jadwal yang terhubung akan dihapus permanen.`,
      confirmLabel: `Hapus (${ids.length})`,
      variant: 'danger',
    });
    if (!ok) return;
    setBulkDeleting(true);
    try {
      const res = await apiJson<{ deletedCount: number }>('/api/v1/playlists/bulk-delete', 'POST', { ids });
      if (detail && ids.includes(detail.id)) setDetail(null);
      if (editingId && ids.includes(editingId)) resetForm();
      sel.clearSelection();
      toast.success(`${res.deletedCount} playlist dihapus.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus playlist terpilih.');
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Playlists & Urutan Tayang"
        description="Buat, edit urutan, atur durasi per slide, dan pantau pemakaian playlist di jadwal/TV."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={editingId ? 'Edit Playlist' : 'Buat Playlist Baru'}
            subtitle={editingId ? 'Versi otomatis naik +1 & TV terkait langsung sinkron' : 'Klik media di bawah untuk menyusun urutan tayang'}
            action={
              editingId && (
                <Button size="sm" onClick={resetForm}>
                  Batal Edit
                </Button>
              )
            }
          />
          <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
            <Field label="Nama Playlist">
              <input
                type="text"
                required
                className={inputClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Promo Weekend Club House"
              />
            </Field>
            <Field label="Deskripsi (opsional)">
              <input
                type="text"
                className={inputClass}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Diputar di zona atas setiap Sabtu-Minggu"
              />
            </Field>

            {editingId && (
              <label className="flex items-center gap-2 text-xs font-medium text-[#3e4853] cursor-pointer">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Playlist aktif (boleh tayang di TV)
              </label>
            )}

            <div>
              <div className="text-xs font-semibold text-[#3e4853] mb-1.5">Tambah Media:</div>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto rounded-lg border border-[#e5e9f2] bg-[#f8f9fa] p-2.5">
                {mediaList.length === 0 ? (
                  <span className="text-xs text-[#8996a4]">Belum ada media. Upload dulu di menu Media.</span>
                ) : (
                  mediaList.map((m) => (
                    <Button key={m.id} type="button" size="sm" onClick={() => addMediaToDraft(m)}>
                      <Plus className="h-3 w-3" />
                      {m.title}
                    </Button>
                  ))
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-[#3e4853] mb-1.5">Urutan Item ({draftItems.length}):</div>
              {draftItems.length === 0 ? (
                <div className="text-xs text-[#8996a4]">Belum ada item dipilih.</div>
              ) : (
                <div className="space-y-2">
                  {draftItems.map((it, idx) => (
                    <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-lg border border-[#e5e9f2] px-2.5 py-2 text-xs">
                      <span className="font-bold text-[#7267ef]">#{idx + 1}</span>
                      <span className="flex-1 font-medium text-[#1c232f] truncate min-w-[100px]">{it.title}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          value={it.durationSeconds}
                          onChange={(e) => {
                            const val = Number(e.target.value || 10);
                            setDraftItems((prev) => prev.map((x, i) => (i === idx ? { ...x, durationSeconds: val } : x)));
                          }}
                          className="w-14 rounded border border-[#dbe0e5] px-1.5 py-1 text-xs"
                          title="Durasi (detik)"
                        />
                        <select
                          value={it.transition}
                          onChange={(e) => {
                            const val = e.target.value as TransitionType;
                            setDraftItems((prev) => prev.map((x, i) => (i === idx ? { ...x, transition: val } : x)));
                          }}
                          className="rounded border border-[#dbe0e5] px-1.5 py-1 text-xs bg-white"
                        >
                          <option value="CROSSFADE">FADE</option>
                          <option value="CUT">CUT</option>
                        </select>
                        <button type="button" onClick={() => moveDraft(idx, -1)} className="p-1 text-[#6c757d] hover:text-[#1c232f] cursor-pointer" title="Geser naik">
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => moveDraft(idx, 1)} className="p-1 text-[#6c757d] hover:text-[#1c232f] cursor-pointer" title="Geser turun">
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-[#ea4d4d] hover:text-[#b92c2c] cursor-pointer"
                          title="Hapus item"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button type="submit" variant={editingId ? 'success' : 'primary'} disabled={saving}>
                {saving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Playlist'}
              </Button>
              {editingId && (
                <Button type="button" onClick={resetForm}>Batal</Button>
              )}
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="Detail Playlist" subtitle="Klik tombol Detail pada daftar di bawah" />
          <div className="p-4 sm:p-5">
            {!detail ? (
              <div className="h-44 flex items-center justify-center text-sm text-[#8996a4]">
                Belum ada playlist yang dipilih.
              </div>
            ) : (
              <div className="space-y-4 text-sm">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-[#1c232f]">{detail.name}</h3>
                    <Badge tone="primary">v{detail.version}</Badge>
                  </div>
                  <p className="text-xs text-[#6c757d] mt-0.5">
                    Total {detail.itemCount} item • {detail.totalDurationSeconds} detik
                    {detail.createdBy ? ` • oleh ${detail.createdBy.fullName}` : ''}
                  </p>
                </div>

                <div className="rounded-lg border border-[#e5e9f2] overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#f8f9fa] text-[#5b6b79]">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Media</th>
                        <th className="px-3 py-2">Durasi</th>
                        <th className="px-3 py-2">Transisi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#edf0f5]">
                      {detail.items.map((it) => (
                        <tr key={it.id}>
                          <td className="px-3 py-2">{it.sortOrder + 1}</td>
                          <td className="px-3 py-2 font-medium text-[#1c232f]">{it.mediaAsset.title}</td>
                          <td className="px-3 py-2">{it.durationSeconds} dtk</td>
                          <td className="px-3 py-2">{it.transition}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="text-xs space-y-1 text-[#5b6b79]">
                  <div>
                    <strong>Dipakai di Jadwal:</strong>{' '}
                    {(detail.usedInSchedules || []).map((s) => `${s.name} (${s.zone})`).join(', ') || 'Belum ada'}
                  </div>
                  <div>
                    <strong>Fallback TV:</strong>{' '}
                    {(detail.usedAsFallbackByDevices || []).map((d) => d.name).join(', ') || 'Tidak ada'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Daftar Playlist"
          subtitle={`Menampilkan ${filteredPlaylists.length} dari ${playlists.length} playlist`}
          action={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial min-w-[140px]">
                <Search className="h-3.5 w-3.5 text-[#8996a4] absolute left-2.5 top-2" />
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); sel.setPage(1); }}
                  placeholder="Cari playlist..."
                  className={`${filterInputClass} w-full sm:w-44 pl-8`}
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE'); sel.setPage(1); }}
                className={filterInputClass}
              >
                <option value="ALL">Semua Status</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Off</option>
              </select>
            </div>
          }
        />

        {isAdmin && (
          <BulkBar
            count={sel.selected.size}
            total={filteredPlaylists.length}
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
          {filteredPlaylists.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#8996a4]">Tidak ada playlist yang cocok.</div>
          ) : (
            sel.pageItems.map((p) => (
              <div key={p.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                    {isAdmin && (
                      <input
                        type="checkbox"
                        className={`${checkboxClass} mt-1 shrink-0`}
                        checked={sel.selected.has(p.id)}
                        onChange={() => sel.toggleOne(p.id)}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#1c232f]">{p.name}</div>
                      {p.description && <div className="text-xs text-[#6c757d]">{p.description}</div>}
                    </div>
                  </label>
                  <Badge tone={p.isActive ? 'success' : 'neutral'}>{p.isActive ? 'ACTIVE' : 'OFF'}</Badge>
                </div>
                <div className="text-xs text-[#5b6b79]">
                  <span className="font-mono font-semibold text-[#7267ef]">v{p.version}</span> • {p.itemCount} item • {p.totalDurationSeconds} detik
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" className="flex-1" onClick={() => viewDetail(p.id)}>
                    <Eye className="h-3.5 w-3.5" /> Detail
                  </Button>
                  <Button size="sm" variant="primary" className="flex-1" onClick={() => startEdit(p)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  {isAdmin ? (
                    <Button size="sm" variant="danger" onClick={() => handleDelete(p)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ) : (
                    <span className="inline-flex items-center px-2 rounded-md border border-[#dbe0e5] bg-[#f8f9fa] text-[#8996a4]">
                      <Lock className="h-3 w-3" />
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
                <th className="px-5 py-3">Nama Playlist</th>
                <th className="px-4 py-3">Versi</th>
                <th className="px-4 py-3">Item &amp; Durasi</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f5]">
              {filteredPlaylists.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="px-5 py-8 text-center text-[#8996a4]">Tidak ada playlist yang cocok.</td>
                </tr>
              ) : (
                sel.pageItems.map((p) => (
                  <tr key={p.id} className={`hover:bg-[#f8f9fc] ${sel.selected.has(p.id) ? 'bg-[#f6f5fe]' : ''}`}>
                    {isAdmin && (
                      <td className="pl-4 pr-2 py-3">
                        <input type="checkbox" className={checkboxClass} checked={sel.selected.has(p.id)} onChange={() => sel.toggleOne(p.id)} />
                      </td>
                    )}
                    <td className="px-5 py-3">
                      <div className="font-semibold text-[#1c232f]">{p.name}</div>
                      {p.description && <div className="text-xs text-[#6c757d]">{p.description}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono">v{p.version}</td>
                    <td className="px-4 py-3 text-xs text-[#5b6b79]">{p.itemCount} item ({p.totalDurationSeconds} detik)</td>
                    <td className="px-4 py-3">
                      <Badge tone={p.isActive ? 'success' : 'neutral'}>{p.isActive ? 'ACTIVE' : 'INACTIVE'}</Badge>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" onClick={() => viewDetail(p.id)}>
                          <Eye className="h-3.5 w-3.5" /> Detail
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => startEdit(p)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                        {isAdmin ? (
                          <Button size="sm" variant="danger" onClick={() => handleDelete(p)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : (
                          <span
                            title="Hapus playlist dikunci khusus ADMIN"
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
        <Pager page={sel.page} totalPages={sel.totalPages} total={filteredPlaylists.length} onChange={sel.setPage} />
      </Card>
    </div>
  );
}
