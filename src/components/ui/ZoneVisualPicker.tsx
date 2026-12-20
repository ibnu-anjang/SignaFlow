'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import type { LayoutZoneDTO, ScreenLayoutDTO } from '@/types/contracts';

/**
 * Icon mini-layar SVG proporsional yang menyorot posisi satu zona di dalam layout TV.
 */
export function ZoneMiniIcon({
  layout,
  activeZoneId,
  size = 34,
}: {
  layout?: Pick<ScreenLayoutDTO, 'canvasWidth' | 'canvasHeight' | 'zones'> | null;
  activeZoneId?: string | null;
  size?: number;
}) {
  if (!layout || !layout.zones.length) {
    return (
      <span
        className="inline-flex items-center justify-center rounded border border-dashed border-[#bec8d0] bg-[#f8f9fa] text-[#7267ef] shrink-0"
        style={{ width: size, height: size }}
        title="Bebas / Semua Zona"
      >
        <Sparkles className="h-3.5 w-3.5" />
      </span>
    );
  }

  const cw = layout.canvasWidth || 1080;
  const ch = layout.canvasHeight || 1920;
  const scale = Math.min(size / cw, size / ch);
  const w = Math.max(14, Math.round(cw * scale));
  const h = Math.max(14, Math.round(ch * scale));

  return (
    <span
      className="inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        width={w}
        height={h}
        viewBox={`0 0 ${cw} ${ch}`}
        className="rounded-[3px] border border-[#cbd5e1] bg-[#0f172a]"
      >
        {layout.zones.map((z) => {
          const isTarget = z.id === activeZoneId;
          return (
            <rect
              key={z.id}
              x={z.x + 12}
              y={z.y + 12}
              width={Math.max(20, z.width - 24)}
              height={Math.max(20, z.height - 24)}
              rx={20}
              fill={isTarget ? '#7267ef' : '#334155'}
              stroke={isTarget ? '#ffffff' : '#64748b'}
              strokeWidth={isTarget ? 28 : 14}
            />
          );
        })}
      </svg>
    </span>
  );
}

/**
 * Pemilih Target Zona Layar berbasis kartu icon visual (menggantikan dropdown teks polos).
 */
export function ZoneVisualPicker({
  layouts,
  value,
  onChange,
  allowEmpty = false,
  emptyLabel = 'Bebas (Semua Zona)',
  filterLayoutId,
}: {
  layouts: ScreenLayoutDTO[];
  value: string;
  onChange: (zoneId: string) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  filterLayoutId?: string | null;
}) {
  const visibleLayouts = filterLayoutId
    ? layouts.filter((l) => l.id === filterLayoutId)
    : layouts;

  const entries: Array<{ layout: ScreenLayoutDTO; zone: LayoutZoneDTO }> = visibleLayouts.flatMap(
    (layout) => layout.zones.map((zone) => ({ layout, zone })),
  );

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-0.5">
      {allowEmpty && (
        <button
          type="button"
          onClick={() => onChange('')}
          className={`flex items-center gap-2 rounded-lg border p-2 text-left transition cursor-pointer ${
            value === ''
              ? 'border-[#7267ef] bg-[#f0effd] ring-1 ring-[#7267ef]'
              : 'border-[#dbe0e5] bg-white hover:bg-[#f8f9fa]'
          }`}
        >
          <ZoneMiniIcon layout={null} size={32} />
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#1c232f] truncate">{emptyLabel}</div>
            <div className="text-[10px] text-[#6c757d] truncate">Universal</div>
          </div>
        </button>
      )}
      {entries.map(({ layout, zone }) => {
        const active = value === zone.id;
        return (
          <button
            key={zone.id}
            type="button"
            onClick={() => onChange(zone.id)}
            className={`flex items-center gap-2 rounded-lg border p-2 text-left transition cursor-pointer ${
              active
                ? 'border-[#7267ef] bg-[#f0effd] ring-1 ring-[#7267ef]'
                : 'border-[#dbe0e5] bg-white hover:bg-[#f8f9fa]'
            }`}
          >
            <ZoneMiniIcon layout={layout} activeZoneId={zone.id} size={32} />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-[#1c232f] truncate">{zone.label}</div>
              <div className="text-[10px] text-[#6c757d] truncate">
                {layout.code} • {zone.width}×{zone.height}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
