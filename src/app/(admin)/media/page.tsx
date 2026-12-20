'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Play, Search, Trash2, Upload } from 'lucide-react';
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
import type {
  DeviceSummaryDTO,
  MediaAssetDTO,
  MediaFitMode,
  MediaInspectResponse,
  ScreenLayoutDTO,
} from '@/types/contracts';

export default function MediaPage() {
  const { isAdmin } = useAuthUser();
  const { toast, confirm } = useFeedback();
  const [items, setItems] = useState<MediaAssetDTO[]>([]);
  const [layouts, setLayouts] = useState<ScreenLayoutDTO[]>([]);
  const [devices, setDevices] = useState<DeviceSummaryDTO[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'IMAGE' | 'VIDEO'>('ALL');
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Upload form state
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [targetZoneId, setTargetZoneId] = useState('');
  const [fitMode, setFitMode] = useState<MediaFitMode>('COVER');
  const [durationSeconds, setDurationSeconds] = useState(10);
  const [enableCrop, setEnableCrop] = useState(true);
  const [inspectResult, setInspectResult] = useState<MediaInspectResponse | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Quick 1-click "Tayangkan ke TV" modal
  const [quickMedia, setQuickMedia] = useState<MediaAssetDTO | null>(null);
  const [quickDeviceId, setQuickDeviceId] = useState('');
  const [quickZoneId, setQuickZoneId] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const sel = useTableSelection(items, 20);

  const allZones = useMemo(
    () =>
      layouts.flatMap((l) =>
        l.zones.map((z) => ({
          ...z,
          layoutId: l.id,
          layoutCode: l.code,
          layoutName: l.name,
        })),
      ),
    [layouts],
  );

  const quickDevice = devices.find((d) => d.id === quickDeviceId) || null;
  const quickZones = useMemo(() => {
    if (quickDevice?.layoutId) {
      const matched = allZones.filter((z) => z.layoutId === quickDevice.layoutId);
      if (matched.length > 0) return matched;
    }
    return allZones;
  }, [allZones, quickDevice]);

  async function loadAll(q = search, t = typeFilter) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (t !== 'ALL') params.set('type', t);
      const [m, l, d] = await Promise.all([
        apiFetch<{ items: MediaAssetDTO[] }>(`/api/v1/media?${params.toString()}`),
        apiFetch<{ items: ScreenLayoutDTO[] }>('/api/v1/layouts'),
        apiFetch<{ items: DeviceSummaryDTO[] }>('/api/v1/devices'),
      ]);
      setItems(m.items);
      setLayouts(l.items);
      setDevices(d.items);
      if (!targetZoneId && l.items[0]?.zones[0]?.id) {
        setTargetZoneId(l.items[0].zones[0].id);
      }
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
      fd.append('durationSeconds', String(durationSeconds));
      if (inspectResult?.type === 'IMAGE' && enableCrop && inspectResult.recommendedCrop) {
        fd.append('crop', JSON.stringify(inspectResult.recommendedCrop));
        fd.append('resizeToTarget', 'true');
      }
      const res = await apiFetch<{ asset: MediaAssetDTO }>('/api/v1/media', {
        method: 'POST',
        body: fd,
      });
      toast.success(`Upload "${res.asset.title}" berhasil! Klik "Tayangkan" untuk langsung tampil di TV.`);
      setFile(null);
      setPreviewUrl(null);
      setTitle('');
      setInspectResult(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `Upload ditolak (${err.code}): ${err.message}` : 'Gagal upload.');
    } finally {
      setUploading(false);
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
    setQuickZoneId(devLayout?.zones[0]?.id || asset.targetZoneId || allZones[0]?.id || '');
  }

  async function handleQuickPublish(e: React.FormEvent) {
    e.preventDefault();
    if (!quickMedia || !quickZoneId) return;
    setQuickBusy(true);
    try {
      const createdPl = await apiJson<{ playlist: { id: string } }>('/api/v1/playlists', 'POST', {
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
      });
      await apiJson('/api/v1/schedules', 'POST', {
        name: `[Cepat] ${quickMedia.title}`,
        playlistId: createdPl.playlist.id,
        deviceId: quickDeviceId || null,
        zoneId: quickZoneId,
        startDate: formatLocalYmd(),
        endDate: null,
        daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
        startTime: '00:00',
        endTime: '23:59',
        priority: 95,
        isActive: true,
      });
      toast.success(`"${quickMedia.title}" langsung ditayangkan (Prioritas 95) ke TV!`);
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
        title="Media & Upload Aman"
        description="Upload foto/video dengan inspeksi magic-bytes, preview sebelum simpan, crop otomatis, dan tombol 1-klik Tayangkan ke TV."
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

      <Card>
        <CardHeader
          title="Daftar Media"
          subtitle={`${items.length} file tersimpan`}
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
            <div className="p-6 text-center text-sm text-[#8996a4]">Belum ada media. Upload file pertama di atas.</div>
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
                {m.type === 'IMAGE' ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={m.publicUrl} alt={m.title} className="h-20 w-14 rounded-lg object-cover border border-[#e5e9f2] shrink-0" />
                ) : (
                  <video src={m.publicUrl} muted className="h-20 w-14 rounded-lg object-cover border border-[#e5e9f2] shrink-0" />
                )}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="font-semibold text-sm text-[#1c232f] truncate">{m.title}</div>
                  <div className="flex flex-wrap gap-1">
                    <Badge tone="info">{m.type}</Badge>
                    <Badge tone="neutral">{m.width}x{m.height}</Badge>
                    <Badge tone="neutral">{m.fitMode}</Badge>
                  </div>
                  <div className="text-[11px] text-[#6c757d]">
                    {formatBytes(m.sizeBytes)} - Zona {m.targetZone}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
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
                <th className="px-4 py-3">Resolusi &amp; Fit</th>
                <th className="px-4 py-3">Ukuran &amp; SHA-256</th>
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
                  <td colSpan={isAdmin ? 6 : 5} className="px-4 py-8 text-center text-[#8996a4]">Belum ada media. Upload file pertama di atas.</td>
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
                      {m.type === 'IMAGE' ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.publicUrl} alt={m.title} className="h-14 w-10 rounded object-cover border border-[#e5e9f2]" />
                      ) : (
                        <video src={m.publicUrl} muted className="h-14 w-10 rounded object-cover border border-[#e5e9f2]" />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1c232f]">{m.title}</div>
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
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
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

      {/* MODAL 1-KLIK TAYANGKAN KE TV */}
      {quickMedia && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#131920]/60 p-4">
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl bg-white border border-[#e5e9f2] shadow-2xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-[#1c232f]">Tayangkan Cepat ke TV</h3>
            <p className="text-xs text-[#6c757d]">
              Otomatis membuat playlist dan jadwal aktif (Prioritas 95) untuk <strong>{quickMedia.title}</strong> agar langsung tampil di TV.
            </p>
            <form onSubmit={handleQuickPublish} className="space-y-3">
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
                label="Zona Layar TV"
                hint={quickDevice ? `Disaring sesuai layout "${quickDevice.layoutMode}" milik TV ini.` : undefined}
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
                <Button type="submit" variant="primary" disabled={quickBusy}>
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
