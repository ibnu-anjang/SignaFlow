'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatBytes } from '@/lib/api-client';
import { Badge, Button } from '@/components/ui/primitives';
import type { MediaAssetDTO } from '@/types/contracts';

/**
 * Pop-up Preview Media universal (bisa menampilkan 1 aset atau slideshow beberapa aset dari Playlist/Jadwal).
 */
export function MediaPreviewModal({
  assets,
  title,
  onClose,
}: {
  assets: MediaAssetDTO[];
  title?: string;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(0);
  if (!assets.length) return null;

  const safeIdx = idx % assets.length;
  const asset = assets[safeIdx];
  const fitVal = asset.fitMode.toLowerCase() as 'cover' | 'contain' | 'fill';

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#131920]/75 p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-white border border-[#e5e9f2] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#edf0f5] px-5 py-3.5 gap-2">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-[#1c232f] truncate">
              {title ? `${title} — ` : ''}
              {asset.title}
            </h3>
            <p className="text-xs text-[#6c757d] truncate">{asset.fileName}</p>
          </div>
          <button onClick={onClose} className="p-1 text-[#8996a4] hover:text-[#1c232f] cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <div className="relative h-64 sm:h-80 rounded-xl overflow-hidden bg-[#020617] border border-[#e5e9f2] flex items-center justify-center">
            {asset.type === 'IMAGE' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={asset.publicUrl} alt={asset.title} className="h-full w-full" style={{ objectFit: fitVal }} />
            ) : (
              <video
                key={asset.id}
                src={asset.publicUrl}
                controls
                autoPlay
                muted
                className="h-full w-full"
                style={{ objectFit: fitVal }}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Badge tone="info">{asset.type}</Badge>
              <Badge tone="neutral">{asset.width}×{asset.height} px</Badge>
              <Badge tone={asset.fitMode === 'FILL' ? 'primary' : 'neutral'}>{asset.fitMode}</Badge>
              <Badge tone="neutral">{formatBytes(asset.sizeBytes)}</Badge>
              {assets.length > 1 && (
                <Badge tone="primary">
                  Media {safeIdx + 1} / {assets.length}
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {assets.length > 1 && (
                <>
                  <Button size="sm" onClick={() => setIdx((i) => (i - 1 + assets.length) % assets.length)}>
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </Button>
                  <Button size="sm" onClick={() => setIdx((i) => (i + 1) % assets.length)}>
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
              <Button size="sm" variant="primary" onClick={onClose}>Tutup</Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
