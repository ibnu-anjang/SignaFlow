'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Columns2,
  Copy,
  Layers,
  Maximize2,
  Minimize2,
  Move,
  Pencil,
  Plus,
  RotateCcw,
  Rows2,
  Save,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react';
import { apiFetch, apiJson, ApiClientError } from '@/lib/api-client';
import { useAuthUser } from '@/components/AdminShell';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import { Alert, Badge, Button, Card, CardHeader, Field, inputClass } from '@/components/ui/primitives';
import type { ScreenLayoutDTO } from '@/types/contracts';

interface DraftZone {
  id?: string;
  localId: string;
  code: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const ZONE_PALETTE = [
  { bg: 'rgba(114, 103, 239, 0.22)', border: '#7267ef', text: '#31259c' },
  { bg: 'rgba(23, 198, 102, 0.22)', border: '#17c666', text: '#0b6e38' },
  { bg: 'rgba(62, 201, 214, 0.24)', border: '#18a3b1', text: '#0f5c64' },
  { bg: 'rgba(255, 162, 29, 0.24)', border: '#e58c0e', text: '#7d4900' },
  { bg: 'rgba(232, 62, 140, 0.20)', border: '#d63384', text: '#7a194a' },
  { bg: 'rgba(99, 102, 241, 0.22)', border: '#4f46e5', text: '#2e279d' },
];

function rectsOverlap(a: DraftZone, b: DraftZone): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function snap(val: number, step = 20): number {
  return Math.round(val / step) * step;
}

function buildStarterZones(preset: string, cw: number, ch: number): Omit<DraftZone, 'localId'>[] {
  const halfW = Math.floor(cw / 2);
  const halfH = Math.floor(ch / 2);
  const thirdW = Math.floor(cw / 3);
  const thirdH = Math.floor(ch / 3);

  switch (preset) {
    case 'SPLIT_LR':
      return [
        { code: 'LEFT', label: 'Zona Kiri', x: 0, y: 0, width: halfW, height: ch },
        { code: 'RIGHT', label: 'Zona Kanan', x: halfW, y: 0, width: cw - halfW, height: ch },
      ];
    case 'SPLIT_TB':
      return [
        { code: 'TOP', label: 'Zona Atas', x: 0, y: 0, width: cw, height: halfH },
        { code: 'BOTTOM', label: 'Zona Bawah', x: 0, y: halfH, width: cw, height: ch - halfH },
      ];
    case 'HERO_LEFT_2_RIGHT': {
      const mainW = Math.floor((cw * 2) / 3);
      return [
        { code: 'MAIN_LEFT', label: 'Utama Kiri', x: 0, y: 0, width: mainW, height: ch },
        { code: 'RIGHT_TOP', label: 'Kanan Atas', x: mainW, y: 0, width: cw - mainW, height: halfH },
        { code: 'RIGHT_BOTTOM', label: 'Kanan Bawah', x: mainW, y: halfH, width: cw - mainW, height: ch - halfH },
      ];
    }
    case 'HERO_TOP_2_BOTTOM': {
      const topH = Math.floor((ch * 2) / 3);
      return [
        { code: 'MAIN_TOP', label: 'Utama Atas', x: 0, y: 0, width: cw, height: topH },
        { code: 'BTM_LEFT', label: 'Bawah Kiri', x: 0, y: topH, width: halfW, height: ch - topH },
        { code: 'BTM_RIGHT', label: 'Bawah Kanan', x: halfW, y: topH, width: cw - halfW, height: ch - topH },
      ];
    }
    case 'HEADER_VIDEO_FOOTER': {
      const barH = Math.max(80, Math.round(ch * 0.14));
      return [
        { code: 'HEADER', label: 'Header Atas', x: 0, y: 0, width: cw, height: barH },
        { code: 'VIDEO_MAIN', label: 'Video Utama Tengah', x: 0, y: barH, width: cw, height: ch - barH * 2 },
        { code: 'FOOTER', label: 'Footer Bawah', x: 0, y: ch - barH, width: cw, height: barH },
      ];
    }
    case 'THREE_ROWS':
      return [
        { code: 'ROW_1', label: 'Baris 1', x: 0, y: 0, width: cw, height: thirdH },
        { code: 'ROW_2', label: 'Baris 2', x: 0, y: thirdH, width: cw, height: thirdH },
        { code: 'ROW_3', label: 'Baris 3', x: 0, y: thirdH * 2, width: cw, height: ch - thirdH * 2 },
      ];
    case 'GRID_2X2':
      return [
        { code: 'TOP_LEFT', label: 'Kiri Atas', x: 0, y: 0, width: halfW, height: halfH },
        { code: 'TOP_RIGHT', label: 'Kanan Atas', x: halfW, y: 0, width: cw - halfW, height: halfH },
        { code: 'BTM_LEFT', label: 'Kiri Bawah', x: 0, y: halfH, width: halfW, height: ch - halfH },
        { code: 'BTM_RIGHT', label: 'Kanan Bawah', x: halfW, y: halfH, width: cw - halfW, height: ch - halfH },
      ];
    case 'THREE_COLS':
      return [
        { code: 'COL_1', label: 'Kolom 1', x: 0, y: 0, width: thirdW, height: ch },
        { code: 'COL_2', label: 'Kolom 2', x: thirdW, y: 0, width: thirdW, height: ch },
        { code: 'COL_3', label: 'Kolom 3', x: thirdW * 2, y: 0, width: cw - thirdW * 2, height: ch },
      ];
    default:
      return [{ code: 'MAIN', label: 'Layar Penuh', x: 0, y: 0, width: cw, height: ch }];
  }
}

export default function LayoutsPage() {
  const { isAdmin } = useAuthUser();
  const { toast, confirm } = useFeedback();
  const [layouts, setLayouts] = useState<ScreenLayoutDTO[]>([]);
  const [selectedLayoutId, setSelectedLayoutId] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftCanvasW, setDraftCanvasW] = useState(1920);
  const [draftCanvasH, setDraftCanvasH] = useState(1080);
  const [draftZones, setDraftZones] = useState<DraftZone[]>([]);
  const [undoStack, setUndoStack] = useState<DraftZone[][]>([]);
  const [showSafeArea, setShowSafeArea] = useState(true);
  const [canvasFullscreen, setCanvasFullscreen] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger' | 'warning'; text: string } | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const [availableStageW, setAvailableStageW] = useState(520);
  const [availableStageH, setAvailableStageH] = useState(440);

  // Modal Buat Layout Baru
  const [createOpen, setCreateOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWidth, setNewWidth] = useState(1920);
  const [newHeight, setNewHeight] = useState(1080);
  const [newPreset, setNewPreset] = useState('HERO_LEFT_2_RIGHT');
  const [creating, setCreating] = useState(false);

  // Drag / Resize / Draw interaction
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [dragOp, setDragOp] = useState<
    | null
    | {
        mode: 'move' | 'resize';
        localId: string;
        startClientX: number;
        startClientY: number;
        orig: DraftZone;
      }
    | {
        mode: 'draw';
        startPxX: number;
        startPxY: number;
        curPxX: number;
        curPxY: number;
      }
  >(null);

  const activeLayout = layouts.find((l) => l.id === selectedLayoutId) || null;
  const isReadOnly = Boolean(activeLayout?.isSystem) || !isAdmin;

  useEffect(() => {
    const updateSize = () => {
      if (canvasFullscreen) {
        setAvailableStageW(Math.max(260, Math.floor(window.innerWidth - 32)));
        setAvailableStageH(Math.max(260, Math.floor(window.innerHeight - 210)));
        return;
      }
      const el = stageWrapRef.current;
      if (!el) return;
      const w = Math.max(240, Math.min(540, Math.floor(el.clientWidth - 24)));
      setAvailableStageW(w);
      setAvailableStageH(w < 420 ? 260 : 440);
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    const el = stageWrapRef.current;
    const ro = el ? new ResizeObserver(updateSize) : null;
    if (el && ro) ro.observe(el);
    return () => {
      window.removeEventListener('resize', updateSize);
      ro?.disconnect();
    };
  }, [canvasFullscreen]);

  async function loadLayouts(selectId?: string) {
    try {
      const res = await apiFetch<{ items: ScreenLayoutDTO[] }>('/api/v1/layouts');
      setLayouts(res.items);
      const targetId = selectId || selectedLayoutId || res.items[0]?.id || '';
      const found = res.items.find((x) => x.id === targetId) || res.items[0];
      if (found) hydrateEditor(found);
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof ApiClientError ? err.message : 'Gagal memuat layout.' });
    }
  }

  function hydrateEditor(lay: ScreenLayoutDTO) {
    setSelectedLayoutId(lay.id);
    setDraftName(lay.name);
    setDraftCanvasW(lay.canvasWidth);
    setDraftCanvasH(lay.canvasHeight);
    const mapped: DraftZone[] = lay.zones.map((z) => ({
      id: z.id,
      localId: z.id,
      code: z.code,
      label: z.label,
      x: z.x,
      y: z.y,
      width: z.width,
      height: z.height,
    }));
    setDraftZones(mapped);
    setUndoStack([]);
    setSelectedZoneId(mapped[0]?.localId || null);
    setDirty(false);
  }

  function pushUndo(snapshot: DraftZone[]) {
    setUndoStack((prev) => [...prev.slice(-19), snapshot.map((z) => ({ ...z }))]);
  }

  function handleUndo() {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setDraftZones(last);
      setDirty(true);
      toast.info('Langkah terakhir dibatalkan (Undo).');
      return prev.slice(0, -1);
    });
  }

  async function selectLayoutSafe(lay: ScreenLayoutDTO) {
    if (lay.id === selectedLayoutId) return;
    if (dirty && !isReadOnly) {
      const ok = await confirm({
        title: 'Buang Perubahan Belum Disimpan?',
        message: `Perubahan draft pada layout "${draftName}" belum disimpan. Tetap pindah ke "${lay.name}"?`,
        confirmLabel: 'Ya, Pindah',
        variant: 'warning',
      });
      if (!ok) return;
    }
    hydrateEditor(lay);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && canvasFullscreen) {
        setCanvasFullscreen(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isReadOnly) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        handleUndo();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReadOnly, canvasFullscreen]);

  useEffect(() => {
    loadLayouts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live overlap check across draftZones
  const overlappingIds = useMemo(() => {
    const bad = new Set<string>();
    for (let i = 0; i < draftZones.length; i++) {
      for (let j = i + 1; j < draftZones.length; j++) {
        if (rectsOverlap(draftZones[i], draftZones[j])) {
          bad.add(draftZones[i].localId);
          bad.add(draftZones[j].localId);
        }
      }
    }
    return bad;
  }, [draftZones]);

  // Display scale of the TV canvas (fluidly fits 1 phone viewport with zero scroll, or full screen in fullscreen mode)
  const { stageW, stageH, scale } = useMemo(() => {
    const maxW = availableStageW;
    const maxH = availableStageH;
    const s = Math.min(maxW / draftCanvasW, maxH / draftCanvasH);
    return {
      scale: s,
      stageW: Math.round(draftCanvasW * s),
      stageH: Math.round(draftCanvasH * s),
    };
  }, [draftCanvasW, draftCanvasH, availableStageW, availableStageH]);

  // Pointer move / up handlers for smooth drag, resize, & draw
  useEffect(() => {
    if (!dragOp) return;

    function onMove(e: PointerEvent) {
      if (!dragOp || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();

      if (dragOp.mode === 'move') {
        const dx = (e.clientX - dragOp.startClientX) / scale;
        const dy = (e.clientY - dragOp.startClientY) / scale;
        const nx = Math.max(0, Math.min(draftCanvasW - dragOp.orig.width, snap(dragOp.orig.x + dx)));
        const ny = Math.max(0, Math.min(draftCanvasH - dragOp.orig.height, snap(dragOp.orig.y + dy)));
        setDraftZones((prev) =>
          prev.map((z) => (z.localId === dragOp.localId ? { ...z, x: nx, y: ny } : z)),
        );
        setDirty(true);
      } else if (dragOp.mode === 'resize') {
        const dx = (e.clientX - dragOp.startClientX) / scale;
        const dy = (e.clientY - dragOp.startClientY) / scale;
        const nw = Math.max(80, Math.min(draftCanvasW - dragOp.orig.x, snap(dragOp.orig.width + dx)));
        const nh = Math.max(80, Math.min(draftCanvasH - dragOp.orig.y, snap(dragOp.orig.height + dy)));
        setDraftZones((prev) =>
          prev.map((z) => (z.localId === dragOp.localId ? { ...z, width: nw, height: nh } : z)),
        );
        setDirty(true);
      } else if (dragOp.mode === 'draw') {
        const curX = Math.max(0, Math.min(draftCanvasW, snap((e.clientX - rect.left) / scale)));
        const curY = Math.max(0, Math.min(draftCanvasH, snap((e.clientY - rect.top) / scale)));
        setDragOp({ ...dragOp, curPxX: curX, curPxY: curY });
      }
    }

    function onUp() {
      if (dragOp && dragOp.mode === 'draw') {
        const x = Math.min(dragOp.startPxX, dragOp.curPxX);
        const y = Math.min(dragOp.startPxY, dragOp.curPxY);
        const width = Math.abs(dragOp.curPxX - dragOp.startPxX);
        const height = Math.abs(dragOp.curPxY - dragOp.startPxY);
        if (width >= 64 && height >= 64) {
          const nextIdx = draftZones.length + 1;
          const localId = 'new-' + crypto.randomUUID();
          const newZone: DraftZone = {
            localId,
            code: `ZONE_${nextIdx}`,
            label: `Zona ${nextIdx}`,
            x,
            y,
            width,
            height,
          };
          setDraftZones((prev) => [...prev, newZone]);
          setSelectedZoneId(localId);
          setDirty(true);
        }
      }
      setDragOp(null);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragOp, scale, draftCanvasW, draftCanvasH, draftZones.length]);

  const selectedZone = draftZones.find((z) => z.localId === selectedZoneId) || null;

  function uniqueCode(base: string): string {
    const clean = base.replace(/[^A-Z0-9_]/g, '_');
    const used = new Set(draftZones.map((z) => z.code.toUpperCase()));
    if (!used.has(clean)) return clean;
    for (let i = 2; i < 99; i++) {
      if (!used.has(`${clean}_${i}`)) return `${clean}_${i}`;
    }
    return `${clean}_${Date.now() % 1000}`;
  }

  function splitSelected(axis: 'vertical' | 'horizontal', ratio = 0.5) {
    if (!selectedZone || isReadOnly) return;
    if (draftZones.length >= 16) {
      setNotice({ tone: 'warning', text: 'Maksimal 16 zona per layout.' });
      return;
    }

    if (axis === 'vertical') {
      const topH = Math.floor(selectedZone.height * ratio);
      const btmH = selectedZone.height - topH;
      if (topH < 64 || btmH < 64) {
        setNotice({ tone: 'warning', text: 'Zona terlalu kecil untuk dibagi lagi (minimal 64 px).' });
        return;
      }
      const newLocalId = 'new-' + crypto.randomUUID();
      const newZone: DraftZone = {
        localId: newLocalId,
        code: uniqueCode(`${selectedZone.code}_B`),
        label: `${selectedZone.label} Bawah`,
        x: selectedZone.x,
        y: selectedZone.y + topH,
        width: selectedZone.width,
        height: btmH,
      };
      setDraftZones((prev) => [
        ...prev.map((z) => (z.localId === selectedZone.localId ? { ...z, height: topH } : z)),
        newZone,
      ]);
      setSelectedZoneId(newLocalId);
      setDirty(true);
    } else {
      const leftW = Math.floor(selectedZone.width * ratio);
      const rightW = selectedZone.width - leftW;
      if (leftW < 64 || rightW < 64) {
        setNotice({ tone: 'warning', text: 'Zona terlalu kecil untuk dibagi lagi (minimal 64 px).' });
        return;
      }
      const newLocalId = 'new-' + crypto.randomUUID();
      const newZone: DraftZone = {
        localId: newLocalId,
        code: uniqueCode(`${selectedZone.code}_R`),
        label: `${selectedZone.label} Kanan`,
        x: selectedZone.x + leftW,
        y: selectedZone.y,
        width: rightW,
        height: selectedZone.height,
      };
      setDraftZones((prev) => [
        ...prev.map((z) => (z.localId === selectedZone.localId ? { ...z, width: leftW } : z)),
        newZone,
      ]);
      setSelectedZoneId(newLocalId);
      setDirty(true);
    }
  }

  function removeSelectedZone() {
    if (!selectedZone || isReadOnly) return;
    if (draftZones.length <= 1) {
      setNotice({ tone: 'warning', text: 'Minimal harus ada 1 zona di dalam layout.' });
      return;
    }
    const next = draftZones.filter((z) => z.localId !== selectedZone.localId);
    setDraftZones(next);
    setSelectedZoneId(next[0]?.localId || null);
    setDirty(true);
  }

  function updateSelectedField<K extends keyof DraftZone>(key: K, val: DraftZone[K]) {
    if (!selectedZone || isReadOnly) return;
    setDraftZones((prev) => prev.map((z) => (z.localId === selectedZone.localId ? { ...z, [key]: val } : z)));
    setDirty(true);
  }

  async function handleSaveChanges() {
    if (!activeLayout || isReadOnly) return;
    if (overlappingIds.size > 0) {
      toast.error('Masih ada zona saling menimpa (merah). Geser/perkecil dulu sebelum menyimpan.');
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiJson<{ layout: ScreenLayoutDTO }>(`/api/v1/layouts/${activeLayout.id}`, 'PUT', {
        name: draftName.trim() || activeLayout.name,
        canvasWidth: draftCanvasW,
        canvasHeight: draftCanvasH,
        zones: draftZones.map((z, idx) => ({
          ...(z.id ? { id: z.id } : {}),
          code: z.code.trim().toUpperCase(),
          label: z.label.trim() || z.code,
          x: Math.round(z.x),
          y: Math.round(z.y),
          width: Math.round(z.width),
          height: Math.round(z.height),
          sortOrder: idx,
        })),
      });
      toast.success('Layout & zona disimpan dan langsung dikirim ke TV terkait via SSE!');
      await loadLayouts(res.layout.id);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `Ditolak Server (${err.code}): ${err.message}` : 'Gagal menyimpan layout.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicateToCustom() {
    if (!activeLayout) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiJson<{ layout: ScreenLayoutDTO }>('/api/v1/layouts', 'POST', {
        name: `${activeLayout.name} (Custom)`,
        canvasWidth: activeLayout.canvasWidth,
        canvasHeight: activeLayout.canvasHeight,
        zones: activeLayout.zones.map((z, idx) => ({
          code: z.code,
          label: z.label,
          x: z.x,
          y: z.y,
          width: z.width,
          height: z.height,
          sortOrder: idx,
        })),
      });
      setNotice({ tone: 'success', text: `Berhasil duplikat ke "${res.layout.name}". Sekarang kamu bebas mengedit & membagi zonanya!` });
      await loadLayouts(res.layout.id);
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof ApiClientError ? err.message : 'Gagal menduplikat layout.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateNewLayout(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setNotice(null);
    try {
      const starter = buildStarterZones(newPreset, newWidth, newHeight);
      const res = await apiJson<{ layout: ScreenLayoutDTO }>('/api/v1/layouts', 'POST', {
        name: newName.trim() || `TV Custom ${newWidth}×${newHeight}`,
        canvasWidth: newWidth,
        canvasHeight: newHeight,
        zones: starter,
      });
      setCreateOpen(false);
      setNewName('');
      setNotice({ tone: 'success', text: `Layout "${res.layout.name}" siap! Klik zona untuk bagi/geser/resize langsung di kanvas.` });
      await loadLayouts(res.layout.id);
    } catch (err) {
      setNotice({ tone: 'danger', text: err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Gagal membuat layout.' });
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteLayout(id: string) {
    const target = layouts.find((l) => l.id === id);
    const ok = await confirm({
      title: 'Hapus Layout Custom?',
      message: `Layout "${target?.name || 'ini'}" beserta semua zonanya akan dihapus permanen (gagal jika masih dipakai TV/jadwal).`,
      confirmLabel: 'Ya, Hapus',
      variant: 'danger',
    });
    if (!ok) return;
    setNotice(null);
    try {
      await apiJson(`/api/v1/layouts/${id}`, 'DELETE');
      toast.success('Layout custom berhasil dihapus.');
      await loadLayouts();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Gagal menghapus layout.');
    }
  }

  // Draw preview box when dragging on empty canvas
  const drawBox =
    dragOp?.mode === 'draw'
      ? {
          x: Math.min(dragOp.startPxX, dragOp.curPxX),
          y: Math.min(dragOp.startPxY, dragOp.curPxY),
          width: Math.abs(dragOp.curPxX - dragOp.startPxX),
          height: Math.abs(dragOp.curPxY - dragOp.startPxY),
        }
      : null;

  return (
    <div className="space-y-5">
      {/* Header (compact on mobile so canvas stays above fold) */}
      <div className="hidden sm:flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1c232f]">Layout Studio Visual (Anti Saling Timpa)</h1>
          <p className="text-sm text-[#6c757d]">
            Klik zona untuk <strong>Bagi 2</strong>, <strong>Geser</strong>, <strong>Resize</strong> dari pojok, atau <strong>Tarik di area kosong</strong> untuk menggambar zona baru.
          </p>
        </div>
        {isAdmin && (
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Buat Layout TV Baru
          </Button>
        )}
      </div>

      {!isAdmin && (
        <Alert tone="warning">
          <strong>Mode Lihat Saja (OPERATOR):</strong> Kamu bisa melihat seluruh template layout &amp; ukuran zona di sini. Pembuatan, pengeditan, dan penghapusan layout dikunci khusus <strong>ADMIN</strong>.
        </Alert>
      )}

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {/* Mobile Sticky Control Bar (clean inset card, zero negative-margin clipping!) */}
      <div className="xl:hidden sticky top-[66px] z-20 rounded-xl bg-white/95 backdrop-blur border border-[#e5e9f2] shadow-sm p-2.5">
        <div className="flex items-center gap-1.5">
          <select
            className="flex-1 min-w-0 rounded-lg border border-[#dbe0e5] bg-white px-2.5 py-2 text-xs font-semibold text-[#1c232f]"
            value={selectedLayoutId}
            onChange={(e) => {
              const found = layouts.find((x) => x.id === e.target.value);
              if (found) void selectLayoutSafe(found);
            }}
          >
            {layouts.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.canvasWidth}×{l.canvasHeight})
              </option>
            ))}
          </select>
          {!isReadOnly && undoStack.length > 0 && (
            <Button size="sm" title="Undo langkah terakhir" onClick={handleUndo}>
              <Undo2 className="h-3.5 w-3.5" />
            </Button>
          )}
          {dirty && activeLayout && !isReadOnly && (
            <Button
              size="sm"
              title="Batalkan perubahan draft"
              onClick={() => {
                hydrateEditor(activeLayout);
                toast.info('Perubahan draft dibatalkan.');
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          )}
          {isReadOnly && isAdmin && (
            <Button size="sm" variant="primary" onClick={handleDuplicateToCustom} disabled={saving} title="Duplikat untuk Diedit">
              <Copy className="h-3.5 w-3.5" />
            </Button>
          )}
          {isAdmin && (
            <Button size="sm" variant="primary" onClick={() => setCreateOpen(true)} title="Buat Layout Baru">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => setCanvasFullscreen((v) => !v)}
            title={canvasFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh Kanvas'}
          >
            {canvasFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
          {!isReadOnly && (
            <Button
              size="sm"
              variant="success"
              onClick={handleSaveChanges}
              disabled={!dirty || saving || overlappingIds.size > 0}
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? '...' : 'Simpan'}
            </Button>
          )}
        </div>
      </div>

      {/* 3-Column Visual Studio */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* LEFT: Layout List (Desktop Sidebar List) */}
        <Card className="hidden xl:block xl:col-span-3 overflow-hidden">
          <CardHeader title="Daftar Layout" subtitle={`${layouts.length} template`} />
          <div className="divide-y divide-[#edf0f5] max-h-[560px] overflow-y-auto">
            {layouts.map((l) => {
              const active = l.id === selectedLayoutId;
              const isLandscape = l.canvasWidth > l.canvasHeight;
              return (
                <div
                  key={l.id}
                  onClick={() => void selectLayoutSafe(l)}
                  className={`px-4 py-3 cursor-pointer transition flex items-center gap-3 ${
                    active ? 'bg-[#f0effd] border-l-4 border-[#7267ef]' : 'hover:bg-[#f8f9fc] border-l-4 border-transparent'
                  }`}
                >
                  <div
                    className={`shrink-0 rounded border-2 flex items-center justify-center text-[9px] font-bold ${
                      active ? 'border-[#7267ef] text-[#7267ef] bg-white' : 'border-[#bec8d0] text-[#8996a4]'
                    }`}
                    style={{ width: isLandscape ? 32 : 20, height: isLandscape ? 20 : 32 }}
                  >
                    {l.zones.length}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-semibold truncate ${active ? 'text-[#5b4ee6]' : 'text-[#1c232f]'}`}>
                      {l.name}
                    </div>
                    <div className="text-[11px] text-[#6c757d]">
                      {l.canvasWidth}×{l.canvasHeight} • {l.isSystem ? 'Preset' : 'Custom'}
                    </div>
                  </div>
                  {!l.isSystem && isAdmin && (
                    <button
                      type="button"
                      title="Hapus layout custom"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteLayout(l.id);
                      }}
                      className="p-1 text-[#8996a4] hover:text-[#ea4d4d] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* CENTER: Interactive Visual TV Canvas */}
        <Card
          className={
            canvasFullscreen
              ? 'fixed inset-0 z-[85] bg-white flex flex-col rounded-none overflow-hidden'
              : 'xl:col-span-6 overflow-hidden'
          }
        >
          <div className="border-b border-[#edf0f5] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-bold text-[#1c232f]">{draftName || 'Pilih Layout'}</h2>
                {isReadOnly ? <Badge tone="info">Preset Bawaan</Badge> : <Badge tone="primary">Custom</Badge>}
              </div>
              <div className="text-xs text-[#6c757d] mt-0.5">
                Resolusi TV: <strong>{draftCanvasW} × {draftCanvasH} px</strong> • {draftZones.length} Zona
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {overlappingIds.size > 0 ? (
                <Badge tone="danger">
                  <TriangleAlert className="h-3 w-3 mr-1" />
                  Saling Menimpa!
                </Badge>
              ) : (
                <Badge tone="success">
                  <CheckCircle2 className="h-3 w-3 mr-1" />
                  Aman (Anti Timpa)
                </Badge>
              )}

              <Button
                size="sm"
                variant={canvasFullscreen ? 'primary' : 'default'}
                onClick={() => setCanvasFullscreen((v) => !v)}
                title={canvasFullscreen ? 'Keluar Layar Penuh (Esc)' : 'Buka Kanvas Layar Penuh'}
              >
                {canvasFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{canvasFullscreen ? 'Keluar Fullscreen' : 'Layar Penuh'}</span>
              </Button>

              {isReadOnly ? (
                isAdmin && (
                  <Button size="sm" variant="primary" onClick={handleDuplicateToCustom} disabled={saving}>
                    <Copy className="h-3.5 w-3.5" />
                    Duplikat untuk Diedit
                  </Button>
                )
              ) : (
                <div className="flex items-center gap-1.5">
                  <Button size="sm" onClick={handleUndo} disabled={undoStack.length === 0} title="Undo (Ctrl+Z)">
                    <Undo2 className="h-3.5 w-3.5" />
                    Undo
                  </Button>
                  {dirty && activeLayout && (
                    <Button
                      size="sm"
                      title="Reset ke versi tersimpan terakhir"
                      onClick={() => {
                        hydrateEditor(activeLayout);
                        toast.info('Draft dikembalikan ke versi tersimpan.');
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="success"
                    onClick={handleSaveChanges}
                    disabled={!dirty || saving || overlappingIds.size > 0}
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Menyimpan...' : dirty ? 'Simpan Perubahan' : 'Tersimpan'}
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Quick Split Toolbar (Desktop only; mobile uses zero-scroll bar below canvas) */}
          {!isReadOnly && (
            <div className="hidden sm:flex bg-[#f8f9fa] border-b border-[#edf0f5] px-5 py-2.5 flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[#5b6b79] mr-1">Aksi Cepat Zona Terpilih:</span>
              <Button size="sm" onClick={() => { pushUndo(draftZones); splitSelected('vertical', 0.5); }} disabled={!selectedZone}>
                <Rows2 className="h-3.5 w-3.5 text-[#7267ef]" />
                Bagi Atas / Bawah
              </Button>
              <Button size="sm" onClick={() => { pushUndo(draftZones); splitSelected('horizontal', 0.5); }} disabled={!selectedZone}>
                <Columns2 className="h-3.5 w-3.5 text-[#7267ef]" />
                Bagi Kiri / Kanan
              </Button>
              <Button size="sm" onClick={() => { pushUndo(draftZones); splitSelected('vertical', 1 / 3); }} disabled={!selectedZone}>
                Bagi 1/3 + 2/3
              </Button>
              <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5b6b79] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSafeArea}
                  onChange={(e) => setShowSafeArea(e.target.checked)}
                  className="rounded border-[#dbe0e5]"
                />
                Batas Info Bar (64px)
              </label>
            </div>
          )}

          {/* Interactive Canvas Stage */}
          <div
            ref={stageWrapRef}
            className={`p-3 sm:p-6 bg-[#f4f6fb] flex flex-col items-center justify-center ${
              canvasFullscreen ? 'flex-1 min-h-0 overflow-hidden' : 'min-h-[280px] sm:min-h-[460px]'
            }`}
          >
            <div
              ref={canvasRef}
              onPointerDown={(e) => {
                if (isReadOnly || e.target !== canvasRef.current) return;
                const rect = canvasRef.current.getBoundingClientRect();
                const pxX = Math.max(0, Math.min(draftCanvasW, snap((e.clientX - rect.left) / scale)));
                const pxY = Math.max(0, Math.min(draftCanvasH, snap((e.clientY - rect.top) / scale)));
                setDragOp({ mode: 'draw', startPxX: pxX, startPxY: pxY, curPxX: pxX, curPxY: pxY });
              }}
              className="relative rounded-xl border-[5px] sm:border-[6px] border-[#1c232f] bg-[#0f172a] shadow-lg overflow-hidden select-none touch-none"
              style={{
                width: stageW,
                height: stageH,
                cursor: isReadOnly ? 'default' : 'crosshair',
                backgroundImage:
                  'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
                backgroundSize: `${Math.max(16, Math.round(stageW / 12))}px ${Math.max(16, Math.round(stageH / 12))}px`,
              }}
            >
              {draftZones.map((z, idx) => {
                const pal = ZONE_PALETTE[idx % ZONE_PALETTE.length];
                const isSelected = z.localId === selectedZoneId;
                const isOverlap = overlappingIds.has(z.localId);

                return (
                  <div
                    key={z.localId}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedZoneId(z.localId);
                      if (isReadOnly) return;
                      pushUndo(draftZones);
                      setDragOp({
                        mode: 'move',
                        localId: z.localId,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        orig: { ...z },
                      });
                    }}
                    className="absolute flex flex-col items-center justify-center text-center p-1.5 transition-shadow"
                    style={{
                      left: `${(z.x / draftCanvasW) * 100}%`,
                      top: `${(z.y / draftCanvasH) * 100}%`,
                      width: `${(z.width / draftCanvasW) * 100}%`,
                      height: `${(z.height / draftCanvasH) * 100}%`,
                      backgroundColor: isOverlap ? 'rgba(234, 77, 77, 0.42)' : pal.bg,
                      border: `2px solid ${isOverlap ? '#ea4d4d' : isSelected ? '#ffffff' : pal.border}`,
                      boxShadow: isSelected ? 'inset 0 0 0 2px #7267ef' : undefined,
                      cursor: isReadOnly ? 'pointer' : 'grab',
                      zIndex: isSelected ? 20 : 10,
                    }}
                  >
                    <div className="rounded bg-white/90 px-2 py-0.5 text-[11px] font-bold text-[#1c232f] shadow-xs max-w-full truncate">
                      {z.label}
                    </div>
                    <div className="mt-0.5 rounded bg-[#1c232f]/80 px-1.5 py-0.5 text-[10px] font-mono text-white">
                      {z.width}×{z.height}
                    </div>
                    {isOverlap && (
                      <div className="mt-1 rounded bg-[#ea4d4d] px-1.5 py-0.5 text-[9px] font-bold text-white">
                        MENIMPA!
                      </div>
                    )}

                    {/* Resize Handle (bottom-right) */}
                    {isSelected && !isReadOnly && (
                      <div
                        title="Tarik untuk mengubah ukuran zona"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          pushUndo(draftZones);
                          setDragOp({
                            mode: 'resize',
                            localId: z.localId,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            orig: { ...z },
                          });
                        }}
                        className="absolute right-0 bottom-0 h-6 w-6 sm:h-4 sm:w-4 bg-[#7267ef] border-2 border-white rounded-tl-md cursor-nwse-resize touch-none"
                      />
                    )}
                  </div>
                );
              })}

              {/* Preview box while drawing new zone on empty space */}
              {drawBox && drawBox.width > 10 && drawBox.height > 10 && (
                <div
                  className="absolute border-2 border-dashed border-[#17c666] bg-[#17c666]/25 pointer-events-none z-30"
                  style={{
                    left: `${(drawBox.x / draftCanvasW) * 100}%`,
                    top: `${(drawBox.y / draftCanvasH) * 100}%`,
                    width: `${(drawBox.width / draftCanvasW) * 100}%`,
                    height: `${(drawBox.height / draftCanvasH) * 100}%`,
                  }}
                />
              )}

              {/* Info Bar & Green Speed Safe-Area Guide (64px bottom strip) */}
              {showSafeArea && (
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-30 border-t border-dashed border-emerald-400/90 bg-emerald-950/55 flex items-center justify-center px-2"
                  style={{ height: `${Math.max(5, (64 / Math.max(1, draftCanvasH)) * 100)}%` }}
                >
                  <span className="text-[9px] font-semibold tracking-wide text-emerald-200 truncate">
                    Area Info Bar &amp; Green Speed (64px)
                  </span>
                </div>
              )}
            </div>

            <div className="mt-2.5 text-[11px] sm:text-xs text-[#6c757d] flex items-center gap-1.5 text-center">
              <Move className="h-3.5 w-3.5 text-[#7267ef] shrink-0" />
              {isReadOnly
                ? isAdmin
                  ? 'Preset bawaan terkunci. Klik "Duplikat untuk Diedit" untuk ubah bebas.'
                  : 'Mode lihat saja (khusus Admin untuk mengedit layout).'
                : 'Geser kotak zona, tarik pojok ungu untuk resize, atau tarik area kosong untuk zona baru.'}
            </div>
          </div>

          {/* Mobile Zero-Scroll Inline Action Bar right below Canvas */}
          <div className="xl:hidden border-t border-[#edf0f5] bg-white px-3 py-2.5">
            {selectedZone ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#1c232f] truncate">
                    {selectedZone.label} <span className="font-mono text-[#7267ef]">({selectedZone.code})</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#6c757d] shrink-0">
                    {selectedZone.width}×{selectedZone.height}
                  </span>
                </div>
                {!isReadOnly && (
                  <div className="grid grid-cols-4 gap-1.5">
                    <Button size="sm" onClick={() => splitSelected('vertical', 0.5)}>
                      <Rows2 className="h-3.5 w-3.5 text-[#7267ef]" />
                      Atas/Bwh
                    </Button>
                    <Button size="sm" onClick={() => splitSelected('horizontal', 0.5)}>
                      <Columns2 className="h-3.5 w-3.5 text-[#7267ef]" />
                      Kiri/Knn
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => setMobileSheetOpen(true)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button size="sm" variant="danger" onClick={removeSelectedZone}>
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-center text-[#8996a4]">Ketuk salah satu kotak zona di atas untuk mengedit.</div>
            )}
          </div>
        </Card>

        {/* RIGHT: Desktop Inspector Panel (hidden on mobile — mobile uses Bottom Sheet!) */}
        <Card className="hidden xl:block xl:col-span-3 overflow-hidden">
          <CardHeader title="Detail Zona Terpilih" subtitle={selectedZone ? selectedZone.code : 'Klik zona di kanvas'} />
          <div className="p-4 space-y-4">
            {!selectedZone ? (
              <div className="py-10 text-center text-xs text-[#8996a4]">
                Klik salah satu kotak zona di kanvas tengah untuk mengubah nama, ukuran, atau membaginya.
              </div>
            ) : (
              <>
                <Field label="Nama / Label Zona">
                  <input
                    type="text"
                    disabled={isReadOnly}
                    className={inputClass}
                    value={selectedZone.label}
                    onChange={(e) => updateSelectedField('label', e.target.value)}
                  />
                </Field>
                <Field label="Kode Zona (Unik)">
                  <input
                    type="text"
                    disabled={isReadOnly}
                    className={`${inputClass} font-mono uppercase`}
                    value={selectedZone.code}
                    onChange={(e) => updateSelectedField('code', e.target.value.toUpperCase())}
                  />
                </Field>

                <div className="border-t border-[#edf0f5] pt-3">
                  <div className="text-[11px] font-bold uppercase text-[#8996a4] mb-2">
                    Koordinat Presisi (Opsional)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="X (px)">
                      <input
                        type="number"
                        min={0}
                        max={draftCanvasW - 64}
                        disabled={isReadOnly}
                        className={inputClass}
                        value={selectedZone.x}
                        onChange={(e) => updateSelectedField('x', Number(e.target.value))}
                      />
                    </Field>
                    <Field label="Y (px)">
                      <input
                        type="number"
                        min={0}
                        max={draftCanvasH - 64}
                        disabled={isReadOnly}
                        className={inputClass}
                        value={selectedZone.y}
                        onChange={(e) => updateSelectedField('y', Number(e.target.value))}
                      />
                    </Field>
                    <Field label="Lebar (px)">
                      <input
                        type="number"
                        min={64}
                        max={draftCanvasW}
                        disabled={isReadOnly}
                        className={inputClass}
                        value={selectedZone.width}
                        onChange={(e) => updateSelectedField('width', Number(e.target.value))}
                      />
                    </Field>
                    <Field label="Tinggi (px)">
                      <input
                        type="number"
                        min={64}
                        max={draftCanvasH}
                        disabled={isReadOnly}
                        className={inputClass}
                        value={selectedZone.height}
                        onChange={(e) => updateSelectedField('height', Number(e.target.value))}
                      />
                    </Field>
                  </div>
                </div>

                {!isReadOnly && (
                  <div className="border-t border-[#edf0f5] pt-3 space-y-2">
                    <Button variant="danger" size="sm" className="w-full" onClick={removeSelectedZone}>
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus Zona Ini
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>
      </div>

      {/* MOBILE BOTTOM SHEET FOR ZONE DETAIL (z-[70] above bottom nav, safe-area padded!) */}
      {mobileSheetOpen && selectedZone && !isReadOnly && (
        <div className="fixed inset-0 z-[70] xl:hidden flex items-end bg-[#131920]/60">
          <div
            className="w-full rounded-t-2xl bg-white p-5 shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
            style={{ paddingBottom: 'calc(1.75rem + env(safe-area-inset-bottom))' }}
          >
            <div className="flex items-center justify-between border-b border-[#edf0f5] pb-3">
              <h3 className="text-base font-bold text-[#1c232f]">Edit Detail Zona</h3>
              <button onClick={() => setMobileSheetOpen(false)} className="p-1 text-[#8996a4] hover:text-[#1c232f]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Label Zona">
                <input
                  type="text"
                  className={inputClass}
                  value={selectedZone.label}
                  onChange={(e) => updateSelectedField('label', e.target.value)}
                />
              </Field>
              <Field label="Kode Unik">
                <input
                  type="text"
                  className={`${inputClass} font-mono uppercase`}
                  value={selectedZone.code}
                  onChange={(e) => updateSelectedField('code', e.target.value.toUpperCase())}
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="X (px)">
                <input type="number" min={0} max={draftCanvasW - 64} className={inputClass} value={selectedZone.x} onChange={(e) => updateSelectedField('x', Number(e.target.value))} />
              </Field>
              <Field label="Y (px)">
                <input type="number" min={0} max={draftCanvasH - 64} className={inputClass} value={selectedZone.y} onChange={(e) => updateSelectedField('y', Number(e.target.value))} />
              </Field>
              <Field label="Lebar (px)">
                <input type="number" min={64} max={draftCanvasW} className={inputClass} value={selectedZone.width} onChange={(e) => updateSelectedField('width', Number(e.target.value))} />
              </Field>
              <Field label="Tinggi (px)">
                <input type="number" min={64} max={draftCanvasH} className={inputClass} value={selectedZone.height} onChange={(e) => updateSelectedField('height', Number(e.target.value))} />
              </Field>
            </div>
            <Button variant="primary" className="w-full" onClick={() => setMobileSheetOpen(false)}>
              Selesai Edit
            </Button>
          </div>
        </div>
      )}

      {/* MODAL BUAT LAYOUT BARU (Visual Starter Blueprints — scrollable on short mobile screens!) */}
      {createOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#131920]/60 p-4">
          <div className="w-full max-w-xl max-h-[88dvh] overflow-y-auto dk-card">
            <div className="flex items-center justify-between border-b border-[#edf0f5] px-6 py-4">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-[#7267ef]" />
                <h3 className="text-base font-bold text-[#1c232f]">Buat Layout TV Custom</h3>
              </div>
              <button onClick={() => setCreateOpen(false)} className="text-[#8996a4] hover:text-[#1c232f] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateNewLayout} className="p-6 space-y-5">
              <Field label="Nama Layout">
                <input
                  type="text"
                  required
                  className={inputClass}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Misal: TV Lobby Utama 16:9"
                />
              </Field>

              <div>
                <div className="text-xs font-semibold text-[#3e4853] mb-2">1. Pilih Ukuran Layar TV</div>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  {[
                    { label: 'Landscape 16:9', w: 1920, h: 1080 },
                    { label: 'Portrait 9:16', w: 1080, h: 1920 },
                    { label: 'TV 4K UHD', w: 3840, h: 2160 },
                  ].map((sz) => {
                    const active = newWidth === sz.w && newHeight === sz.h;
                    return (
                      <button
                        key={sz.label}
                        type="button"
                        onClick={() => {
                          setNewWidth(sz.w);
                          setNewHeight(sz.h);
                        }}
                        className={`rounded-lg border p-2.5 text-left transition cursor-pointer ${
                          active
                            ? 'border-[#7267ef] bg-[#f0effd] text-[#5b4ee6]'
                            : 'border-[#dbe0e5] hover:bg-[#f8f9fa] text-[#3e4853]'
                        }`}
                      >
                        <div className="text-xs font-bold">{sz.label}</div>
                        <div className="text-[11px] opacity-80">
                          {sz.w} × {sz.h}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Lebar Custom (px)">
                    <input
                      type="number"
                      min={240}
                      max={7680}
                      required
                      className={inputClass}
                      value={newWidth}
                      onChange={(e) => setNewWidth(Number(e.target.value))}
                    />
                  </Field>
                  <Field label="Tinggi Custom (px)">
                    <input
                      type="number"
                      min={240}
                      max={7680}
                      required
                      className={inputClass}
                      value={newHeight}
                      onChange={(e) => setNewHeight(Number(e.target.value))}
                    />
                  </Field>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#3e4853] mb-2">
                  2. Pilih Pola Pembagian Awal (Otomatis Mengikuti Ukuran Layar {newWidth}×{newHeight})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'FULL', label: 'Sesuaikan Layar (1 Penuh)' },
                    { id: 'SPLIT_LR', label: 'Kiri & Kanan (2)' },
                    { id: 'SPLIT_TB', label: 'Atas & Bawah (2)' },
                    { id: 'HERO_LEFT_2_RIGHT', label: 'Utama + 2 Kanan (3)' },
                    { id: 'HERO_TOP_2_BOTTOM', label: 'Hero Atas + 2 Bawah (3)' },
                    { id: 'HEADER_VIDEO_FOOTER', label: 'Header + Video + Footer (3)' },
                    { id: 'THREE_ROWS', label: '3 Baris (3)' },
                    { id: 'THREE_COLS', label: '3 Kolom (3)' },
                    { id: 'GRID_2X2', label: 'Grid 2×2 (4)' },
                  ].map((bp) => {
                    const previewZones = buildStarterZones(bp.id, newWidth || 1920, newHeight || 1080);
                    const cw = newWidth || 1920;
                    const ch = newHeight || 1080;
                    const scale = Math.min(44 / cw, 34 / ch);
                    const svgW = Math.max(18, Math.round(cw * scale));
                    const svgH = Math.max(18, Math.round(ch * scale));
                    const active = newPreset === bp.id;
                    return (
                      <button
                        key={bp.id}
                        type="button"
                        onClick={() => setNewPreset(bp.id)}
                        className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border p-2.5 text-[11px] font-semibold transition cursor-pointer ${
                          active
                            ? 'border-[#7267ef] bg-[#f0effd] text-[#4c3fd9] ring-1 ring-[#7267ef]'
                            : 'border-[#dbe0e5] bg-white text-[#3e4853] hover:bg-[#f8f9fa]'
                        }`}
                      >
                        <svg
                          width={svgW}
                          height={svgH}
                          viewBox={`0 0 ${cw} ${ch}`}
                          className="rounded-[3px] border border-[#cbd5e1] bg-[#0f172a]"
                        >
                          {previewZones.map((z, idx) => (
                            <rect
                              key={idx}
                              x={z.x + 18}
                              y={z.y + 18}
                              width={Math.max(20, z.width - 36)}
                              height={Math.max(20, z.height - 36)}
                              rx={20}
                              fill={active ? '#7267ef' : '#475569'}
                              stroke="#ffffff"
                              strokeWidth={18}
                            />
                          ))}
                        </svg>
                        <span className="text-center leading-tight">{bp.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#edf0f5]">
                <Button type="button" onClick={() => setCreateOpen(false)}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" disabled={creating}>
                  {creating ? 'Membuat...' : 'Buat & Buka di Studio'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
