'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Crop, Link2, Link2Off, Maximize2, Minimize2, Move } from 'lucide-react';
import { Field, inputClass } from '@/components/ui/primitives';

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ImageCropResizeEditorProps {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  crop: CropRect;
  onCropChange: (next: CropRect) => void;
  resizeW: string;
  resizeH: string;
  onResizeChange: (w: string, h: string) => void;
  recommendedCrop?: CropRect | null;
  targetWidth?: number | null;
  targetHeight?: number | null;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

const MIN_CROP = 32;

export function ImageCropResizeEditor({
  imageUrl,
  imageWidth,
  imageHeight,
  crop,
  onCropChange,
  resizeW,
  resizeH,
  onResizeChange,
  recommendedCrop,
  targetWidth,
  targetHeight,
}: ImageCropResizeEditorProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [lockRatio, setLockRatio] = useState(true);
  const [showNumbers, setShowNumbers] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [dragState, setDragState] = useState<{
    handle: DragHandle;
    startClientX: number;
    startClientY: number;
    orig: CropRect;
  } | null>(null);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  // Clamp helper
  const clampCrop = (r: CropRect): CropRect => {
    const w = Math.max(MIN_CROP, Math.min(imageWidth, Math.round(r.width)));
    const h = Math.max(MIN_CROP, Math.min(imageHeight, Math.round(r.height)));
    const x = Math.max(0, Math.min(imageWidth - w, Math.round(r.x)));
    const y = Math.max(0, Math.min(imageHeight - h, Math.round(r.y)));
    return { x, y, width: w, height: h };
  };

  useEffect(() => {
    if (!dragState) return;
    function onPointerMove(e: PointerEvent) {
      if (!dragState || !stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const scaleX = imageWidth / rect.width;
      const scaleY = imageHeight / rect.height;
      const dx = (e.clientX - dragState.startClientX) * scaleX;
      const dy = (e.clientY - dragState.startClientY) * scaleY;
      const o = dragState.orig;

      if (dragState.handle === 'move') {
        const nx = Math.max(0, Math.min(imageWidth - o.width, Math.round(o.x + dx)));
        const ny = Math.max(0, Math.min(imageHeight - o.height, Math.round(o.y + dy)));
        onCropChange({ x: nx, y: ny, width: o.width, height: o.height });
        return;
      }

      let left = o.x;
      let top = o.y;
      let right = o.x + o.width;
      let bottom = o.y + o.height;

      if (dragState.handle === 'nw' || dragState.handle === 'sw') {
        left = Math.max(0, Math.min(right - MIN_CROP, Math.round(o.x + dx)));
      }
      if (dragState.handle === 'ne' || dragState.handle === 'se') {
        right = Math.min(imageWidth, Math.max(left + MIN_CROP, Math.round(o.x + o.width + dx)));
      }
      if (dragState.handle === 'nw' || dragState.handle === 'ne') {
        top = Math.max(0, Math.min(bottom - MIN_CROP, Math.round(o.y + dy)));
      }
      if (dragState.handle === 'sw' || dragState.handle === 'se') {
        bottom = Math.min(imageHeight, Math.max(top + MIN_CROP, Math.round(o.y + o.height + dy)));
      }

      onCropChange({
        x: left,
        y: top,
        width: Math.max(MIN_CROP, right - left),
        height: Math.max(MIN_CROP, bottom - top),
      });
    }

    function onPointerUp() {
      setDragState(null);
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [dragState, imageWidth, imageHeight, onCropChange]);

  function startDrag(handle: DragHandle, e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragState({
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      orig: { ...crop },
    });
  }

  function applyRatio(ratioW: number, ratioH: number) {
    const targetRatio = ratioW / ratioH;
    const imgRatio = imageWidth / imageHeight;
    let w = imageWidth;
    let h = imageHeight;
    if (imgRatio > targetRatio) {
      h = imageHeight;
      w = Math.round(h * targetRatio);
    } else {
      w = imageWidth;
      h = Math.round(w / targetRatio);
    }
    const next = clampCrop({
      x: Math.floor((imageWidth - w) / 2),
      y: Math.floor((imageHeight - h) / 2),
      width: w,
      height: h,
    });
    onCropChange(next);
  }

  function handleResizeWChange(val: string) {
    if (!val) {
      onResizeChange('', lockRatio ? '' : resizeH);
      return;
    }
    const num = Number(val);
    if (lockRatio && Number.isFinite(num) && num > 0 && crop.width > 0 && crop.height > 0) {
      const propH = Math.max(16, Math.round((num * crop.height) / crop.width));
      onResizeChange(val, String(propH));
    } else {
      onResizeChange(val, resizeH);
    }
  }

  function handleResizeHChange(val: string) {
    if (!val) {
      onResizeChange(lockRatio ? '' : resizeW, '');
      return;
    }
    const num = Number(val);
    if (lockRatio && Number.isFinite(num) && num > 0 && crop.width > 0 && crop.height > 0) {
      const propW = Math.max(16, Math.round((num * crop.width) / crop.height));
      onResizeChange(String(propW), val);
    } else {
      onResizeChange(resizeW, val);
    }
  }

  const leftPct = (crop.x / Math.max(1, imageWidth)) * 100;
  const topPct = (crop.y / Math.max(1, imageHeight)) * 100;
  const widthPct = (crop.width / Math.max(1, imageWidth)) * 100;
  const heightPct = (crop.height / Math.max(1, imageHeight)) * 100;

  const ratioButtons = (
    <div className="flex flex-wrap gap-1">
      <button
        type="button"
        onClick={() => onCropChange({ x: 0, y: 0, width: imageWidth, height: imageHeight })}
        className="rounded border border-[#dbe0e5] bg-white px-2 py-1 text-[11px] font-medium text-[#1c232f] hover:bg-[#f0effd] cursor-pointer"
      >
        Asli
      </button>
      <button
        type="button"
        onClick={() => applyRatio(16, 9)}
        className="rounded border border-[#dbe0e5] bg-white px-2 py-1 text-[11px] font-medium text-[#1c232f] hover:bg-[#f0effd] cursor-pointer"
      >
        16:9
      </button>
      <button
        type="button"
        onClick={() => applyRatio(9, 16)}
        className="rounded border border-[#dbe0e5] bg-white px-2 py-1 text-[11px] font-medium text-[#1c232f] hover:bg-[#f0effd] cursor-pointer"
      >
        9:16
      </button>
      <button
        type="button"
        onClick={() => applyRatio(1, 1)}
        className="rounded border border-[#dbe0e5] bg-white px-2 py-1 text-[11px] font-medium text-[#1c232f] hover:bg-[#f0effd] cursor-pointer"
      >
        1:1
      </button>
      {recommendedCrop && targetWidth && targetHeight && (
        <button
          type="button"
          onClick={() => {
            onCropChange(clampCrop(recommendedCrop));
            onResizeChange(String(targetWidth), String(targetHeight));
          }}
          className="rounded border border-[#7267ef] bg-[#f0effd] text-[#4c3fd9] px-2 py-1 text-[11px] font-semibold cursor-pointer"
        >
          Pas Zona ({targetWidth}×{targetHeight})
        </button>
      )}
    </div>
  );

  const stageElement = (isFs: boolean) => (
    <div
      ref={stageRef}
      className="relative select-none overflow-hidden rounded"
      style={{
        aspectRatio: `${imageWidth} / ${imageHeight}`,
        maxHeight: isFs ? 'calc(100dvh - 155px)' : '260px',
        maxWidth: '100%',
        width: imageWidth >= imageHeight ? (isFs ? 'min(94vw, 1100px)' : '100%') : 'auto',
        height: imageWidth < imageHeight ? (isFs ? 'min(76dvh, 720px)' : '260px') : 'auto',
        touchAction: 'none',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt="Area Crop"
        draggable={false}
        className="block h-full w-full object-contain pointer-events-none select-none"
      />

      {/* Dimmed Outer Mask using box-shadow on the crop box */}
      <div
        onPointerDown={(e) => startDrag('move', e)}
        className="absolute border-2 border-[#7267ef] cursor-move"
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
          boxShadow: '0 0 0 9999px rgba(11, 18, 32, 0.62)',
        }}
      >
        {/* Rule of thirds guide lines */}
        <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
          <div className="border-r border-b border-white/25" />
          <div className="border-r border-b border-white/25" />
          <div className="border-b border-white/25" />
          <div className="border-r border-b border-white/25" />
          <div className="border-r border-b border-white/25" />
          <div className="border-b border-white/25" />
          <div className="border-r border-white/25" />
          <div className="border-r border-white/25" />
          <div />
        </div>

        {/* Live dimension badge inside crop box */}
        <div className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-[#131920]/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
          {crop.width}×{crop.height}px
        </div>

        {/* 4 Corner Touch-Friendly Handles (36px hit target) */}
        <button
          type="button"
          aria-label="Resize kiri atas"
          onPointerDown={(e) => startDrag('nw', e)}
          className="absolute -left-4 -top-4 h-9 w-9 flex items-center justify-center cursor-nwse-resize touch-none"
        >
          <span className="h-4 w-4 rounded-sm bg-white border-2 border-[#7267ef] shadow" />
        </button>
        <button
          type="button"
          aria-label="Resize kanan atas"
          onPointerDown={(e) => startDrag('ne', e)}
          className="absolute -right-4 -top-4 h-9 w-9 flex items-center justify-center cursor-nesw-resize touch-none"
        >
          <span className="h-4 w-4 rounded-sm bg-white border-2 border-[#7267ef] shadow" />
        </button>
        <button
          type="button"
          aria-label="Resize kiri bawah"
          onPointerDown={(e) => startDrag('sw', e)}
          className="absolute -left-4 -bottom-4 h-9 w-9 flex items-center justify-center cursor-nesw-resize touch-none"
        >
          <span className="h-4 w-4 rounded-sm bg-white border-2 border-[#7267ef] shadow" />
        </button>
        <button
          type="button"
          aria-label="Resize kanan bawah"
          onPointerDown={(e) => startDrag('se', e)}
          className="absolute -right-4 -bottom-4 h-9 w-9 flex items-center justify-center cursor-nwse-resize touch-none"
        >
          <span className="h-4 w-4 rounded-sm bg-white border-2 border-[#7267ef] shadow" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Preset Ratio + Fullscreen Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-[#5b6b79]">
          <Move className="h-3.5 w-3.5 text-[#7267ef]" />
          <span>Geser kotak atau tarik 4 sudut untuk crop langsung</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {ratioButtons}
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="inline-flex items-center gap-1 rounded border border-[#7267ef] bg-[#7267ef] text-white px-2.5 py-1 text-[11px] font-semibold hover:bg-[#5e53df] cursor-pointer"
            title="Perbesar area crop ke layar penuh"
          >
            <Maximize2 className="h-3 w-3" />
            Layar Penuh
          </button>
        </div>
      </div>

      {/* Interactive Visual Stage (Inline or Fullscreen Overlay) */}
      {!fullscreen ? (
        <div className="flex justify-center rounded-xl bg-[#0b1220] p-3 border border-[#dbe0e5]">
          {stageElement(false)}
        </div>
      ) : (
        <div className="fixed inset-0 z-[95] bg-[#0b1220] text-white flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#131920] px-3 sm:px-5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Crop className="h-4 w-4 text-[#938bff] shrink-0" />
              <span className="text-xs sm:text-sm font-bold truncate">Mode Fullscreen Crop Gambar</span>
              <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-mono text-emerald-300">
                {crop.width}×{crop.height}px
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ratioButtons}
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#17c666] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#13a856] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                Selesai
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                title="Keluar Layar Penuh (Esc)"
              >
                <Minimize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center p-3 sm:p-6 overflow-hidden">
            {stageElement(true)}
          </div>
          <div className="border-t border-white/10 bg-[#131920] px-4 py-2 text-center text-[11px] text-slate-300">
            Geser kotak ungu atau tarik sudut putih di foto • Resize Output:{' '}
            <strong>{resizeW && resizeH ? `${resizeW}×${resizeH} px` : `Auto (${crop.width}×${crop.height} px)`}</strong>
          </div>
        </div>
      )}

      {/* Collapsible Manual Precision Controls (always expanded on sm+, collapsible on mobile) */}
      <div className="rounded-lg border border-[#e5e9f2] bg-white">
        <button
          type="button"
          onClick={() => setShowNumbers((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-[#1c232f] cursor-pointer sm:cursor-default"
        >
          <span className="inline-flex items-center gap-1.5">
            <Crop className="h-3.5 w-3.5 text-[#7267ef]" />
            Atur Angka Presisi (Crop &amp; Resize Output)
          </span>
          <span className="sm:hidden text-[#6c757d]">
            {showNumbers ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        <div className={`${showNumbers ? 'block' : 'hidden'} sm:block border-t border-[#edf0f5] p-3 space-y-3`}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <Field label="Crop X (px)">
              <input
                type="number"
                min={0}
                max={Math.max(0, imageWidth - MIN_CROP)}
                className={inputClass}
                value={crop.x}
                onChange={(e) => onCropChange(clampCrop({ ...crop, x: Number(e.target.value || 0) }))}
              />
            </Field>
            <Field label="Crop Y (px)">
              <input
                type="number"
                min={0}
                max={Math.max(0, imageHeight - MIN_CROP)}
                className={inputClass}
                value={crop.y}
                onChange={(e) => onCropChange(clampCrop({ ...crop, y: Number(e.target.value || 0) }))}
              />
            </Field>
            <Field label="Lebar Crop">
              <input
                type="number"
                min={MIN_CROP}
                max={imageWidth}
                className={inputClass}
                value={crop.width}
                onChange={(e) => onCropChange(clampCrop({ ...crop, width: Number(e.target.value || MIN_CROP) }))}
              />
            </Field>
            <Field label="Tinggi Crop">
              <input
                type="number"
                min={MIN_CROP}
                max={imageHeight}
                className={inputClass}
                value={crop.height}
                onChange={(e) => onCropChange(clampCrop({ ...crop, height: Number(e.target.value || MIN_CROP) }))}
              />
            </Field>
          </div>

          <div className="pt-2 border-t border-[#edf0f5] flex flex-wrap items-end gap-2 text-xs">
            <div className="flex-1 min-w-[110px]">
              <Field label="Resize Lebar (px, ops.)">
                <input
                  type="number"
                  min={16}
                  max={7680}
                  placeholder={`Auto (${crop.width})`}
                  className={inputClass}
                  value={resizeW}
                  onChange={(e) => handleResizeWChange(e.target.value)}
                />
              </Field>
            </div>
            <button
              type="button"
              onClick={() => setLockRatio((v) => !v)}
              title={lockRatio ? 'Rasio aspek terkunci (proporsional)' : 'Rasio aspek bebas'}
              className={`mb-0.5 inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium cursor-pointer ${
                lockRatio
                  ? 'border-[#7267ef] bg-[#f0effd] text-[#4c3fd9]'
                  : 'border-[#dbe0e5] bg-[#f8f9fa] text-[#5b6b79]'
              }`}
            >
              {lockRatio ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{lockRatio ? 'Kunci Rasio' : 'Bebas'}</span>
            </button>
            <div className="flex-1 min-w-[110px]">
              <Field label="Resize Tinggi (px, ops.)">
                <input
                  type="number"
                  min={16}
                  max={7680}
                  placeholder={`Auto (${crop.height})`}
                  className={inputClass}
                  value={resizeH}
                  onChange={(e) => handleResizeHChange(e.target.value)}
                />
              </Field>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
