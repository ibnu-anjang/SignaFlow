'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Lock, Play, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, apiJson, ApiClientError, formatBytes, formatLocalYmd } from '@/lib/api-client';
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
  inputClass,
  PageHeader,
  Pager,
  tableScrollClass,
} from '@/components/ui/primitives';
import { ImageCropResizeEditor } from '@/components/ui/ImageCropResizeEditor';
import { ZoneMiniIcon, ZoneVisualPicker } from '@/components/ui/ZoneVisualPicker';
import type {
  DeviceSummaryDTO,
  MediaAssetDTO,
  MediaFitMode,
  MediaInspectResponse,
  PlaylistDTO,
  ScreenLayoutDTO,
} from '@/types/contracts';

const FIT_MODE_LABELS: Record<MediaFitMode, string> = {
  COVER: 'COVER (Penuhi Kotak)',
  CONTAIN: 'CONTAIN (Utuh Tanpa Potong)',
  FILL: 'FILL (Sesuaikan Layar)',
};

export default function MediaPage() {
  const { isAdmin } = useAuthUser();
  const { toast, confirm } = useFeedback();
  const [items, setItems] = useState<MediaAssetDTO[]>([]);
  const [layouts, setLayouts] = useState<ScreenLayoutDTO[]>([]);
  const [devices, setDevices] = useState<DeviceSummaryDTO[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistDTO[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'IMAGE' | 'VIDEO'>('ALL');
  const [loading, setLoading] = useState(true);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Pop-up Modal Upload Media
  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [targetZoneId, setTargetZoneId] = useState('');
  const [fitMode, setFitMode] = useState<MediaFitMode>('COVER');
  const [durationSeconds, setDurationSeconds] = useState(10);
  const [enableCrop, setEnableCrop] = useState(false);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [cropW, setCropW] = useState(0);
  const [cropH, setCropH] = useState(0);
  const [resizeW, setResizeW] = useState('');
  const [resizeH, setResizeH] = useState('');
  const [inspectResult, setInspectResult] = useState<MediaInspectResponse | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Modal Preview & Edit Media Asset
  const [previewMedia, setPreviewMedia] = useState<MediaAssetDTO | null>(null);
  const [previewPlaylists, setPreviewPlaylists] = useState<Array<{ id: string; name: string; isActive: boolean }>>([]);
  const [editTitle, setEditTitle] = useState('');
  const [editFitMode, setEditFitMode] = useState<MediaFitMode>('COVER');
  const [editTargetZoneId, setEditTargetZoneId] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Modal 1-klik Tayangkan ke TV
  const [quickMedia, setQuickMedia] = useState<MediaAssetDTO | null>(null);
  const [quickDeviceId, setQuickDeviceId] = useState('');
  const [quickZoneId, setQuickZoneId] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);

  const sel = useTableSelection(items, 20);

  const zoneToLayout = useMemo(() => {
    const map = new Map<string, ScreenLayoutDTO>();
    for (const l of layouts) {
      for (const z of l.zones) map.set(z.id, l);
    }
    return map;
  }, [layouts]);

  const mediaUsageMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const pl of playlists) {
      const seen = new Set<string>();
      for (const item of pl.items || []) {
        const assetId = item.mediaAsset?.id;
        if (assetId && !seen.has(assetId)) {
          seen.add(assetId);
          map.set(assetId, (map.get(assetId) || 0) + 1);
        }
      }
    }
    return map;
  }, [playlists]);

  const quickDevice = devices.find((d) => d.id === quickDeviceId) || null;
  const allZones = useMemo(
    () => layouts.flatMap((layout) =>
      layout.zones.map((zone) => ({
        ...zone,
        layoutCode: layout.code,
      }))
    ),
    [layouts]
  );
  const quickZones = useMemo(() => {
    if (quickDevice) {
      const layout = layouts.find((item) => item.id === quickDevice.layoutId);
      if (layout) {
        return layout.zones.map((zone) => ({
          ...zone,
          layoutCode: layout.code,
        }));
      }
    }
    return allZones;
  }, [allZones, layouts, quickDevice]);

  async function loadAll(q = search, t = typeFilter) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (t !== 'ALL') params.set('type', t);
      const [m, l, d, p] = await Promise.all([
        apiFetch<{ items: MediaAssetDTO[] }>(`/api/v1/media?${params.toString()}`),
        apiFetch<{ items: ScreenLayoutDTO[] }>('/api/v1/layouts'),
        apiFetch<{ items: DeviceSummaryDTO[] }>('/api/v1/devices'),
        apiFetch<{ items: PlaylistDTO[] }>('/api/v1/playlists'),
      ]);
      setItems(m.items);
      setLayouts(l.items);
      setDevices(d.items);
      setPlaylists(p.items);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat media.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function resetUploadModal() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setTitle('');
    setTargetZoneId('');
    setFitMode('COVER');
    setEnableCrop(false);
    setCropX(0);
    setCropY(0);
    setCropW(0);
    setCropH(0);
    setResizeW('');
    setResizeH('');
    setInspectResult(null);
    setUploadOpen(false);
  }

  async function runInspect(selectedFile: File, zoneId: string) {
    setInspecting(true);
    setInspectResult(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      if (zoneId) fd.append('targetZoneId', zoneId);
      const res = await apiFetch<MediaInspectResponse>('/api/v1/media/inspect', {
        method: 'POST',
        body: fd,
      });
      setInspectResult(res);
      if (res.type === 'IMAGE') {
        const rec = res.recommendedCrop;
        setCropX(rec ? rec.x : 0);
        setCropY(rec ? rec.y : 0);
        setCropW(rec ? rec.width : res.width);
        setCropH(rec ? rec.height : res.height);
      }
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `Inspeksi ditolak (${err.code}): ${err.message}` : 'File tidak valid.');
    } finally {
      setInspecting(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0] || null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setInspectResult(null);
    if (!selected) {
      setPreviewUrl(null);
      return;
    }
    setPreviewUrl(URL.createObjectURL(selected));
    if (!title) setTitle(selected.name.replace(/\.[^.]+$/, ''));
    runInspect(selected, targetZoneId);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title.trim() || file.name);
      if (targetZoneId) fd.append('targetZoneId', targetZoneId);
      fd.append('fitMode', fitMode);
      if (inspectResult?.type === 'IMAGE' && enableCrop && cropW >= 32 && cropH >= 32) {
        fd.append('crop', JSON.stringify({ x: cropX, y: cropY, width: cropW, height: cropH }));
        if (targetZoneId && !resizeW && !resizeH) {
          fd.append('resizeToTarget', 'true');
        }
      }
      if (inspectResult?.type === 'IMAGE' && Number(resizeW) >= 16 && Number(resizeH) >= 16) {
        fd.append('resizeWidth', String(Math.round(Number(resizeW))));
        fd.append('resizeHeight', String(Math.round(Number(resizeH))));
      }
      const res = await apiFetch<{ asset: MediaAssetDTO }>('/api/v1/media', {
        method: 'POST',
        body: fd,
      });
      toast.success(`Upload "${res.asset.title}" berhasil!`);
      resetUploadModal();
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `Upload ditolak (${err.code}): ${err.message}` : 'Gagal upload.');
    } finally {
      setUploading(false);
    }
  }

  async function openPreview(m: MediaAssetDTO) {
    setPreviewMedia(m);
    setEditTitle(m.title);
    setEditFitMode(m.fitMode);
    setEditTargetZoneId(m.targetZoneId || '');
    setPreviewPlaylists([]);
    try {
      const res = await apiFetch<{
        asset: MediaAssetDTO;
        usedInPlaylists: Array<{ id: string; name: string; isActive: boolean }>;
      }>(`/api/v1/media/${m.id}`);
      setPreviewMedia(res.asset);
      setPreviewPlaylists(res.usedInPlaylists);
    } catch {
      // Keep local asset info
    }
  }

  async function handleSaveMediaMeta(e: React.FormEvent) {
    e.preventDefault();
    if (!previewMedia) return;
    setSavingMeta(true);
    try {
      await apiJson(`/api/v1/media/${previewMedia.id}`, 'PATCH', {
        title: editTitle.trim(),
        fitMode: editFitMode,
        targetZoneId: editTargetZoneId || null,
      });
      toast.success(`Media "${editTitle.trim()}" diperbarui & dikirim ke TV.`);
      setPreviewMedia(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memperbarui media.');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleDelete(m: MediaAssetDTO) {
    const ok = await confirm({
      title: 'Hapus Media Permanen?',
      message: `File "${m.title}" (${formatBytes(m.sizeBytes)}) akan dihapus permanen dari server.`,
      confirmLabel: 'Ya, Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiJson(`/api/v1/media/${m.id}`, 'DELETE');
      if (previewMedia?.id === m.id) setPreviewMedia(null);
      toast.success(`Media "${m.title}" berhasil dihapus.`);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Gagal menghapus media.');
    }
  }

  async function handleBulkDelete(ids: string[]) {
    const ok = await confirm({
      title: 'Hapus Media Terpilih?',
      message: `${ids.length} media terpilih akan dihapus (file yang masih dipakai playlist otomatis dilewati).`,
      confirmLabel: `Hapus (${ids.length})`,
      variant: 'danger',
    });
    if (!ok) return;
    setBulkDeleting(true);
    try {
      const res = await apiJson<{ deletedCount: number; skipped: string[] }>('/api/v1/media/bulk-delete', 'POST', { ids });
      sel.clearSelection();
      if (res.skipped.length > 0) {
        toast.warning(`${res.deletedCount} dihapus; ${res.skipped.length} dilewati karena masih dipakai playlist.`);
      } else {
        toast.success(`${res.deletedCount} media berhasil dihapus.`);
      }
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus media terpilih.');
    } finally {
      setBulkDeleting(false);
    }
  }

  function openQuickPublish(asset: MediaAssetDTO) {
    setQuickMedia(asset);
    const defaultDev = devices[0]?.id || '';
    setQuickDeviceId(defaultDev);
    const dev = devices.find((d) => d.id === defaultDev);
    const devLayout = layouts.find((l) => l.id === dev?.layoutId);
    setQuickZoneId(devLayout?.zones[0]?.id || asset.targetZoneId || layouts[0]?.zones[0]?.id || '');
  }

  async function handleQuickPublish(e: React.FormEvent) {
    e.preventDefault();
    if (!quickMedia || !quickZoneId) return;
    setQuickBusy(true);
    try {
      await apiJson('/api/v1/playlists', 'POST', {
        name: `[Cepat] ${quickMedia.title}`,
        description: 'Dibuat otomatis dari tombol Tayangkan Cepat',
        items: [
          {
            mediaAssetId: quickMedia.id,
            sortOrder: 0,
            durationSeconds: quickMedia.durationSeconds || 10,
            transition: 'CROSSFADE',
          },
        ],
        publish: {
          scheduleName: `[Cepat] ${quickMedia.title}`,
          deviceId: quickDeviceId || null,
          zoneId: quickZoneId,
          startDate: formatLocalYmd(),
          endDate: null,
          daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
          startTime: '00:00',
          endTime: '23:59',
        },
      });
      toast.success(`"${quickMedia.title}" langsung masuk antrian tayang di TV!`);
      setQuickMedia(null);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menayangkan media.');
    } finally {
      setQuickBusy(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Perpustakaan Media"
        description="Klik foto/video untuk preview & edit Fit Mode, atau klik Upload Media untuk menambah aset baru."
        actions={
          <Button variant="primary" onClick={() => setUploadOpen(true)}>
            <Plus className="h-4 w-4" />
            Upload Media Baru
          </Button>
        }
      />

      <div className="flex justify-end">
        <Button type="button" variant="primary" onClick={() => setUploadOpen(true)}><Upload className="h-4 w-4" /> Upload Media Baru</Button>
      </div>

       {uploadOpen && (
         <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
           <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white shadow-2xl">
             <div className="flex items-center justify-between border-b border-[#e5e9f2] px-4 py-3">
               <div>
                 <h2 className="font-bold text-[#1c232f]">Upload Media Baru</h2>
                 <p className="text-xs text-[#6c757d]">JPG/PNG/WebP maks 25MB - MP4/WebM maks 250MB</p>
               </div>
               <Button type="button" onClick={() => setUploadOpen(false)}>Tutup</Button>
             </div>
             </div>
           </div>
         )}
              <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Upload Media Baru" subtitle="JPG/PNG/WebP maks 25MB - MP4/WebM maks 250MB" />
          <form onSubmit={handleUpload} className="p-4 sm:p-5 space-y-4">
            <Field label="Pilih File Foto / Video">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                onChange={handleFileChange}
                className={inputClass}
                required
              />
            </Field>

            <Field label="Judul Media">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Promo Driving Range Pagi"
                className={inputClass}
              />
            </Field>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Target Zona Layar">
                <select
                  className={inputClass}
                  value={targetZoneId}
                  onChange={(e) => {
                    setTargetZoneId(e.target.value);
                    if (file) runInspect(file, e.target.value);
                  }}
                >
                  {allZones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.layoutCode} {"->"} {z.label} ({z.width}x{z.height})
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Fit Mode">
                <select
                  className={inputClass}
                  value={fitMode}
                  onChange={(e) => setFitMode(e.target.value as MediaFitMode)}
                >
                  <option value="COVER">COVER (Penuhi Kotak)</option>
                  <option value="CONTAIN">CONTAIN (Utuh Tanpa Potong)</option>
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-center">
              <Field label="Durasi Default (detik)">
                <input
                  type="number"
                  min={1}
                  max={3600}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Number(e.target.value || 10))}
                  className={inputClass}
                />
              </Field>

              {inspectResult?.type === 'IMAGE' && (
                <label className="flex items-center gap-2 text-xs text-[#3e4853] sm:pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableCrop}
                    onChange={(e) => setEnableCrop(e.target.checked)}
                    className="rounded border-[#dbe0e5]"
                  />
                  Crop &amp; resize aman sesuai rasio zona
                </label>
              )}
            </div>

            <Button type="submit" variant="primary" className="w-full sm:w-auto" disabled={!file || uploading || inspecting}>
              <Upload className="h-4 w-4" />
              {uploading ? 'Mengunggah...' : 'Simpan ke Perpustakaan Media'}
            </Button>
          </form>
        </Card>

        <Card>
          <CardHeader title="Preview Before Upload" subtitle="Verifikasi dimensi, rasio aspek, & keamanan dari server" />
          <div className="p-4 sm:p-5 space-y-3">
            {!previewUrl ? (
              <div className="h-48 sm:h-56 rounded-xl border border-dashed border-[#dbe0e5] bg-[#f8f9fa] flex items-center justify-center text-sm text-[#8996a4] text-center px-4">
                Pilih file untuk melihat preview &amp; cek keamanan server.
              </div>
            ) : (
              <div className="rounded-xl overflow-hidden bg-[#0f172a] border border-[#e5e9f2] flex items-center justify-center max-h-64">
                {file?.type.startsWith('video/') ? (
                  <video src={previewUrl} controls muted className="max-h-64 w-auto" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt="Preview" className="max-h-64 w-auto object-contain" />
                )}
              </div>
            )}

            {inspecting && <div className="text-xs text-[#6c757d]">Memeriksa magic-bytes &amp; dimensi di server...</div>}

            {inspectResult && (
              <div className="rounded-lg border border-[#e5e9f2] bg-[#f8f9fa] p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone="info">{inspectResult.type}</Badge>
                  <Badge tone="neutral">Asli: {inspectResult.width}x{inspectResult.height}</Badge>
                  <Badge tone="success">Target: {inspectResult.targetWidth}x{inspectResult.targetHeight}</Badge>
                </div>
                {inspectResult.warnings.length > 0 ? (
                  <ul className="list-disc pl-4 text-[#c27400] space-y-0.5">
                    {inspectResult.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-[#0f914a] font-medium">Resolusi &amp; rasio aspek pas untuk zona target.</div>
                )}
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* DAFTAR MEDIA LANGSUNG DI ATAS */}
      <Card>
        <CardHeader
          title="Daftar Media"
          subtitle={`${items.length} file tersimpan • Durasi tayang diatur saat menyusun Playlist`}
          action={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="h-3.5 w-3.5 text-[#8996a4] absolute left-2.5 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadAll(search, typeFilter)}
                  placeholder="Cari judul..."
                  className="w-full sm:w-44 rounded-lg border border-[#dbe0e5] pl-8 pr-3 py-1.5 text-xs focus:border-[#7267ef] focus:outline-none"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => {
                  const next = e.target.value as 'ALL' | 'IMAGE' | 'VIDEO';
                  setTypeFilter(next);
                  loadAll(search, next);
                }}
                className="rounded-lg border border-[#dbe0e5] px-2.5 py-1.5 text-xs bg-white"
              >
                <option value="ALL">Semua</option>
                <option value="IMAGE">Gambar</option>
                <option value="VIDEO">Video</option>
              </select>
              <Button size="sm" onClick={() => loadAll(search, typeFilter)}>
                Cari
              </Button>
            </div>
          }
        />

        {isAdmin && (
          <BulkBar
            count={sel.selected.size}
            total={items.length}
            onSelectAll={sel.selectAllFiltered}
            onClear={sel.clearSelection}
            onDelete={() => handleBulkDelete(sel.selectedIds)}
            deleting={bulkDeleting}
          />
        )}

        {/* Mobile Card View (< md) ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ZERO horizontal scroll! */}
        <div className="md:hidden divide-y divide-[#edf0f5] max-h-[65vh] overflow-y-auto">
          {isAdmin && sel.pageItems.length > 0 && (
            <div className="px-4 py-2 bg-[#f8f9fa] text-xs text-[#5b6b79]">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" className={checkboxClass} checked={sel.allOnPageSelected} onChange={sel.toggleAllOnPage} />
                Pilih semua di halaman ({sel.pageItems.length})
              </label>
            </div>
          )}
          {loading ? (
            <div className="p-6 text-center text-sm text-[#8996a4]">Memuat media...</div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#8996a4]">
              Belum ada media. Klik <strong>Upload Media Baru</strong> di kanan atas.
            </div>
          ) : (
            sel.pageItems.map((m) => (
              <div key={m.id} className="p-4 flex gap-3 items-start">
                {isAdmin && (
                  <input
                    type="checkbox"
                    className={`${checkboxClass} mt-1 shrink-0`}
                    checked={sel.selected.has(m.id)}
                    onChange={() => sel.toggleOne(m.id)}
                  />
                )}
                <button
                  type="button"
                  onClick={() => openPreview(m)}
                  className="relative group shrink-0 cursor-pointer"
                  title="Klik untuk Preview & Edit"
                >
                  {m.type === 'IMAGE' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.publicUrl} alt={m.title} className="h-20 w-14 rounded-lg object-cover border border-[#e5e9f2]" />
                  ) : (
                    <video src={m.publicUrl} muted className="h-20 w-14 rounded-lg object-cover border border-[#e5e9f2]" />
                  )}
                </button>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="font-semibold text-sm text-[#1c232f] truncate">{m.title}</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ZoneMiniIcon layout={m.targetZoneId ? zoneToLayout.get(m.targetZoneId) : null} activeZoneId={m.targetZoneId} size={22} />
                    <Badge tone="info">{m.type}</Badge>
                    <Badge tone="neutral">{m.width}x{m.height}</Badge>
                    <Badge tone="neutral">{m.fitMode}</Badge>
                  </div>
                  <div className="text-[11px] text-[#6c757d]">
                    {formatBytes(m.sizeBytes)} - Zona {m.targetZone}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <Button size="sm" onClick={() => openPreview(m)}>
                      <Eye className="h-3.5 w-3.5" />
                      Preview
                    </Button>
                    <Button size="sm" variant="primary" className="flex-1" onClick={() => openQuickPublish(m)}>
                      <Play className="h-3.5 w-3.5" />
                      Tayangkan
                    </Button>
                    {isAdmin ? (
                      <Button size="sm" variant="danger" onClick={() => handleDelete(m)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[#dbe0e5] bg-[#f8f9fa] px-2 py-1.5 text-[11px] text-[#8996a4]">
                        <Lock className="h-3 w-3" />
                      </span>
                    )}
                  </div>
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
                <th className="px-4 py-3">Preview</th>
                <th className="px-4 py-3">Judul &amp; File</th>
                <th className="px-4 py-3">Target Zona &amp; Fit</th>
                <th className="px-4 py-3">Resolusi &amp; Ukuran</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f5]">
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="px-4 py-8 text-center text-[#8996a4]">Memuat media...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="px-4 py-8 text-center text-[#8996a4]">
                    Belum ada media. Klik <strong>Upload Media Baru</strong> di kanan atas.
                  </td>
                </tr>
              ) : (
                sel.pageItems.map((m) => (
                  <tr key={m.id} className={`hover:bg-[#f8f9fc] ${sel.selected.has(m.id) ? 'bg-[#f6f5fe]' : ''}`}>
                    {isAdmin && (
                      <td className="pl-4 pr-2 py-3">
                        <input type="checkbox" className={checkboxClass} checked={sel.selected.has(m.id)} onChange={() => sel.toggleOne(m.id)} />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openPreview(m)}
                        className="cursor-pointer block rounded overflow-hidden border border-[#e5e9f2] hover:ring-2 hover:ring-[#7267ef]"
                        title="Klik untuk Preview Media"
                      >
                        {m.type === 'IMAGE' ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.publicUrl} alt={m.title} className="h-14 w-10 object-cover" />
                        ) : (
                          <video src={m.publicUrl} muted className="h-14 w-10 object-cover" />
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1c232f] flex items-center gap-2 flex-wrap">
                        <span>{m.title}</span>
                        {(mediaUsageMap.get(m.id) || 0) > 0 && (
                          <Badge tone="success">Dipakai di {mediaUsageMap.get(m.id)} Playlist</Badge>
                        )}
                      </div>
                      <div className="text-xs text-[#6c757d]">{m.fileName}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <Badge tone="info">{m.type}</Badge>{' '}
                      <span className="font-medium text-[#3e4853]">{m.width}x{m.height}</span>
                      <div className="text-[#6c757d] mt-0.5">{m.targetZone} - {m.fitMode}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5b6b79]">
                      <div>{formatBytes(m.sizeBytes)}</div>
                      <div className="font-mono text-[11px] text-[#8996a4]" title={m.checksumSha256}>
                        {m.checksumSha256.slice(0, 14)}...
                      </div>
                      <div className="text-[#8996a4] mt-0.5">{formatBytes(m.sizeBytes)}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" onClick={() => openPreview(m)} title="Preview & Edit Fit Mode">
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => openQuickPublish(m)}>
                          <Play className="h-3.5 w-3.5" />
                          Tayangkan
                        </Button>
                        {isAdmin ? (
                          <Button size="sm" variant="danger" onClick={() => handleDelete(m)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : (
                          <span
                            title="Hapus media dikunci khusus ADMIN"
                            className="inline-flex items-center gap-1 rounded-md border border-[#dbe0e5] bg-[#f8f9fa] px-2 py-1 text-[11px] text-[#8996a4]"
                          >
                            <Lock className="h-3 w-3" />
                            Admin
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
        <Pager page={sel.page} totalPages={sel.totalPages} total={items.length} onChange={sel.setPage} />
      </Card>

      {/* POP-UP MODAL UPLOAD MEDIA BARU */}
      {uploadOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#131920]/60 p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-[#e5e9f2] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#edf0f5] px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-[#1c232f]">Upload Media Baru</h3>
                <p className="text-xs text-[#6c757d]">JPG/PNG/WebP maks 25MB • MP4/WebM maks 250MB • Durasi diatur di Playlist</p>
              </div>
              <button onClick={resetUploadModal} className="p-1 text-[#8996a4] hover:text-[#1c232f] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleUpload} className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3.5">
                  <Field label="Pilih File Foto / Video">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                      onChange={handleFileChange}
                      className={inputClass}
                      required
                    />
                  </Field>
                  <Field label="Judul Media">
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Promo Driving Range Pagi"
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Fit Mode (Cara Tampil di Layar)">
                    <select
                      className={inputClass}
                      value={fitMode}
                      onChange={(e) => setFitMode(e.target.value as MediaFitMode)}
                    >
                      <option value="COVER">{FIT_MODE_LABELS.COVER}</option>
                      <option value="CONTAIN">{FIT_MODE_LABELS.CONTAIN}</option>
                      <option value="FILL">{FIT_MODE_LABELS.FILL}</option>
                    </select>
                  </Field>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#3e4853]">Preview Before Upload</div>
                  {!previewUrl ? (
                    <div className="h-44 rounded-xl border border-dashed border-[#dbe0e5] bg-[#f8f9fa] flex items-center justify-center text-xs text-[#8996a4] text-center px-4">
                      Pilih file untuk melihat preview &amp; cek keamanan server.
                    </div>
                  ) : (
                    <div className="h-44 rounded-xl overflow-hidden bg-[#0f172a] border border-[#e5e9f2] flex items-center justify-center">
                      {file?.type.startsWith('video/') ? (
                        <video src={previewUrl} controls muted className="h-full w-full" style={{ objectFit: fitMode.toLowerCase() as 'cover' | 'contain' | 'fill' }} />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={previewUrl} alt="Preview" className="h-full w-full" style={{ objectFit: fitMode.toLowerCase() as 'cover' | 'contain' | 'fill' }} />
                      )}
                    </div>
                  )}
                  {inspecting && <div className="text-[11px] text-[#6c757d]">Memeriksa magic-bytes &amp; dimensi...</div>}
                  {inspectResult && (
                    <div className="rounded-lg border border-[#e5e9f2] bg-[#f8f9fa] p-2.5 text-[11px] space-y-1">
                      <div className="flex flex-wrap gap-1">
                        <Badge tone="info">{inspectResult.type}</Badge>
                        <Badge tone="neutral">{inspectResult.width}×{inspectResult.height}</Badge>
                      </div>
                      {inspectResult.warnings.length > 0 && (
                        <div className="text-[#c27400]">{inspectResult.warnings[0]}</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <Field
                label="Target Zona Layar (Opsional — Klik Icon)"
                hint="Default Bebas agar media bisa dipakai di layout/zona mana saja."
              >
                <ZoneVisualPicker
                  layouts={layouts}
                  value={targetZoneId}
                  allowEmpty
                  onChange={(zId) => {
                    setTargetZoneId(zId);
                    if (file && zId) runInspect(file, zId);
                  }}
                />
              </Field>

              {inspectResult?.type === 'IMAGE' && previewUrl && (
                <div className="rounded-xl border border-[#e5e9f2] bg-[#f8f9fa] p-3.5 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#1c232f] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableCrop}
                      onChange={(e) => setEnableCrop(e.target.checked)}
                      className={checkboxClass}
                    />
                    Aktifkan Crop &amp; Resize Gambar (Asli: {inspectResult.width}×{inspectResult.height} px)
                  </label>

                  {enableCrop && (
                    <ImageCropResizeEditor
                      imageUrl={previewUrl}
                      imageWidth={inspectResult.width}
                      imageHeight={inspectResult.height}
                      crop={{ x: cropX, y: cropY, width: cropW, height: cropH }}
                      onCropChange={(next) => {
                        setCropX(next.x);
                        setCropY(next.y);
                        setCropW(next.width);
                        setCropH(next.height);
                      }}
                      resizeW={resizeW}
                      resizeH={resizeH}
                      onResizeChange={(w, h) => {
                        setResizeW(w);
                        setResizeH(h);
                      }}
                      recommendedCrop={targetZoneId ? inspectResult.recommendedCrop : null}
                      targetWidth={targetZoneId ? inspectResult.targetWidth : null}
                      targetHeight={targetZoneId ? inspectResult.targetHeight : null}
                    />
                  )}
                </div>
              )}

              <div className="sticky bottom-0 -mx-6 -mb-6 mt-2 flex justify-end gap-2 border-t border-[#edf0f5] bg-white/95 backdrop-blur px-6 py-3.5 rounded-b-2xl">
                <Button type="button" onClick={resetUploadModal}>Batal</Button>
                <Button type="submit" variant="primary" disabled={!file || uploading || inspecting}>
                  <Upload className="h-4 w-4" />
                  {uploading ? 'Mengunggah...' : 'Simpan Media'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PREVIEW & EDIT MEDIA ASSET */}
      {previewMedia && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#131920]/70 p-4">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-[#e5e9f2] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#edf0f5] px-6 py-4">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#1c232f] truncate">Preview Media Asset</h3>
                <p className="text-xs text-[#6c757d] truncate">{previewMedia.fileName}</p>
              </div>
              <button onClick={() => setPreviewMedia(null)} className="p-1 text-[#8996a4] hover:text-[#1c232f] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="h-64 sm:h-72 rounded-xl overflow-hidden bg-[#020617] border border-[#e5e9f2] flex items-center justify-center">
                {previewMedia.type === 'IMAGE' ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewMedia.publicUrl}
                    alt={previewMedia.title}
                    className="h-full w-full"
                    style={{ objectFit: editFitMode.toLowerCase() as 'cover' | 'contain' | 'fill' }}
                  />
                ) : (
                  <video
                    src={previewMedia.publicUrl}
                    controls
                    muted
                    className="h-full w-full"
                    style={{ objectFit: editFitMode.toLowerCase() as 'cover' | 'contain' | 'fill' }}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge tone="info">{previewMedia.type}</Badge>
                <Badge tone="neutral">{previewMedia.width}×{previewMedia.height} px</Badge>
                <Badge tone="neutral">{formatBytes(previewMedia.sizeBytes)}</Badge>
                <Badge tone="neutral">
                  Dipakai di {previewPlaylists.length} playlist
                  {previewPlaylists.length > 0 ? `: ${previewPlaylists.map((p) => p.name).join(', ')}` : ''}
                </Badge>
              </div>

              <form onSubmit={handleSaveMediaMeta} className="space-y-3.5 pt-2 border-t border-[#edf0f5]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Judul Media">
                    <input type="text" required className={inputClass} value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                  </Field>
                  <Field label="Fit Mode di Layar TV">
                    <select className={inputClass} value={editFitMode} onChange={(e) => setEditFitMode(e.target.value as MediaFitMode)}>
                      <option value="COVER">{FIT_MODE_LABELS.COVER}</option>
                      <option value="CONTAIN">{FIT_MODE_LABELS.CONTAIN}</option>
                      <option value="FILL">{FIT_MODE_LABELS.FILL}</option>
                    </select>
                  </Field>
                </div>
                <Field label="Target Zona Layar (Opsional)">
                  <ZoneVisualPicker layouts={layouts} value={editTargetZoneId} allowEmpty onChange={setEditTargetZoneId} />
                </Field>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" onClick={() => setPreviewMedia(null)}>Tutup</Button>
                  <Button type="submit" variant="success" disabled={savingMeta}>
                    {savingMeta ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1-KLIK TAYANGKAN KE TV */}
      {quickMedia && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#131920]/60 p-4">
          <div className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-2xl bg-white border border-[#e5e9f2] shadow-2xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#1c232f]">Tayangkan Cepat ke TV</h3>
            <p className="text-xs text-[#6c757d]">
              Otomatis membuat playlist &amp; memasukkan <strong>{quickMedia.title}</strong> ke antrian tayang TV.
            </p>
            <form onSubmit={handleQuickPublish} className="space-y-3.5">
              <Field label="Target TV Kiosk">
                <select
                  className={inputClass}
                  value={quickDeviceId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setQuickDeviceId(id);
                    const dev = devices.find((d) => d.id === id);
                    const devLayout = layouts.find((l) => l.id === dev?.layoutId);
                    if (devLayout?.zones[0]?.id) setQuickZoneId(devLayout.zones[0].id);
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
                label="Pilih Zona Layar TV (Klik Icon)"
                hint={quickDevice ? `Menampilkan zona milik layout "${quickDevice.layoutMode}"` : undefined}
              >
                <select className={inputClass} value={quickZoneId} onChange={(e) => setQuickZoneId(e.target.value)} required>
                  {quickZones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.layoutCode}{' -> '}{z.label} ({z.width}x{z.height})
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" onClick={() => setQuickMedia(null)}>Batal</Button>
                <Button type="submit" variant="primary" disabled={quickBusy || !quickZoneId}>
                  {quickBusy ? 'Mengirim...' : 'Tayangkan Sekarang'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
