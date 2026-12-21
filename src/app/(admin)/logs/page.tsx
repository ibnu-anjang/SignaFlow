'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, Info, Monitor, RefreshCw, Search, Server, ShieldAlert, Trash2, UserCheck, XCircle } from 'lucide-react';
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
  filterInputClass,
  PageHeader,
  Pager,
  tableScrollClass,
} from '@/components/ui/primitives';
import type { DeviceSummaryDTO, LogLevel } from '@/types/contracts';

interface ActivityLogItem {
  id: string;
  deviceId: string | null;
  deviceName: string;
  deviceLocation: string | null;
  source: 'CMS' | 'TV' | 'SERVER' | string;
  actorEmail: string | null;
  level: LogLevel;
  eventType: string;
  eventLabel?: string;
  message: string;
  metadata: unknown;
  createdAt: string;
}

interface LogCounts {
  total: number;
  info: number;
  warn: number;
  error: number;
}

const SOURCE_META: Record<string, { label: string; tone: 'primary' | 'info' | 'neutral'; icon: typeof Monitor }> = {
  TV: { label: 'TV Kiosk', tone: 'info', icon: Monitor },
  CMS: { label: 'CMS Staf', tone: 'primary', icon: UserCheck },
  SERVER: { label: 'Server Sync', tone: 'neutral', icon: Server },
};

const LEVEL_META: Record<LogLevel, { label: string; tone: 'info' | 'warning' | 'danger' }> = {
  INFO: { label: 'INFO', tone: 'info' },
  WARN: { label: 'WARNING', tone: 'warning' },
  ERROR: { label: 'ERROR', tone: 'danger' },
};

export default function LogsPage() {
  const { isAdmin } = useAuthUser();
  const { toast, confirm } = useFeedback();
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [counts, setCounts] = useState<LogCounts>({ total: 0, info: 0, warn: 0, error: 0 });
  const [devices, setDevices] = useState<DeviceSummaryDTO[]>([]);
  const [level, setLevel] = useState<string>('ALL');
  const [source, setSource] = useState<string>('ALL');
  const [deviceId, setDeviceId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const sel = useTableSelection(logs, 25);

  async function handleBulkDelete(ids?: string[]) {
    const isAll = !ids;
    const ok = await confirm({
      title: isAll ? 'Bersihkan Semua Log?' : 'Hapus Log Terpilih?',
      message: isAll
        ? 'Seluruh riwayat log aktivitas sistem & TV akan dihapus permanen dari database.'
        : `${ids.length} entri log terpilih akan dihapus permanen.`,
      confirmLabel: isAll ? 'Ya, Bersihkan Semua' : `Hapus (${ids.length})`,
      variant: 'danger',
    });
    if (!ok) return;
    setBulkDeleting(true);
    try {
      const res = await apiJson<{ deletedCount: number }>(
        '/api/v1/logs/bulk-delete',
        'POST',
        isAll ? { olderThanDays: 0 } : { ids },
      );
      sel.clearSelection();
      toast.success(`${res.deletedCount} log berhasil dihapus.`);
      await loadLogs();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal menghapus log.');
    } finally {
      setBulkDeleting(false);
    }
  }

  async function loadLogs(lvl = level, src = source, dev = deviceId, q = search) {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (lvl !== 'ALL') params.set('level', lvl);
      if (src !== 'ALL') params.set('source', src);
      if (dev) params.set('deviceId', dev);
      if (q.trim()) params.set('q', q.trim());
      const [lRes, dRes] = await Promise.all([
        apiFetch<{ items: ActivityLogItem[]; counts?: LogCounts }>(`/api/v1/logs?${params.toString()}`),
        apiFetch<{ items: DeviceSummaryDTO[] }>('/api/v1/devices'),
      ]);
      setLogs(lRes.items);
      if (lRes.counts) setCounts(lRes.counts);
      setDevices(dRes.items);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat log.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isAdmin) loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <Card className="p-8 text-center max-w-lg mx-auto mt-10 space-y-3">
        <ShieldAlert className="h-10 w-10 text-[#ea4d4d] mx-auto" />
        <h2 className="text-lg font-bold text-[#1c232f]">Akses Khusus Administrator</h2>
        <p className="text-sm text-[#6c757d]">
          Halaman Log Aktivitas &amp; Diagnostik hanya dapat dibuka oleh akun dengan role <strong>ADMIN</strong>.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Log Aktivitas CMS & TV ↔ Server"
        description="Pantau seluruh kejadian antara staf CMS, Server Sinkronisasi, dan TV Kiosk dalam bahasa yang mudah dipahami."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => loadLogs()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Muat Ulang
            </Button>
            {logs.length > 0 && (
              <Button variant="danger" onClick={() => handleBulkDelete()} disabled={bulkDeleting}>
                <Trash2 className="h-4 w-4" />
                Bersihkan Semua Log
              </Button>
            )}
          </div>
        }
      />

      {/* Skala Level Summary Cards (klik untuk filter cepat) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { key: 'ALL', label: 'Semua Kejadian', count: counts.total, tone: 'border-[#dbe0e5] text-[#1c232f]', activeBg: 'bg-[#f0effd] border-[#7267ef]', icon: Server, iconColor: 'text-[#7267ef]' },
          { key: 'INFO', label: 'INFO (Normal)', count: counts.info, tone: 'border-[#dbe0e5] text-[#0369a1]', activeBg: 'bg-[#e0f2fe] border-[#0284c7]', icon: Info, iconColor: 'text-[#0284c7]' },
          { key: 'WARN', label: 'WARNING (Peringatan)', count: counts.warn, tone: 'border-[#dbe0e5] text-[#b45309]', activeBg: 'bg-[#fef3c7] border-[#d97706]', icon: AlertTriangle, iconColor: 'text-[#d97706]' },
          { key: 'ERROR', label: 'ERROR (Gangguan)', count: counts.error, tone: 'border-[#dbe0e5] text-[#b91c1c]', activeBg: 'bg-[#fee2e2] border-[#dc2626]', icon: XCircle, iconColor: 'text-[#dc2626]' },
        ].map((card) => {
          const Icon = card.icon;
          const active = level === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setLevel(card.key);
                loadLogs(card.key, source, deviceId, search);
              }}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer flex items-center gap-3 bg-white hover:shadow-xs ${
                active ? card.activeBg : card.tone
              }`}
            >
              <Icon className={`h-5 w-5 shrink-0 ${card.iconColor}`} />
              <div className="min-w-0">
                <div className="text-lg font-bold leading-tight">{card.count}</div>
                <div className="text-[11px] font-semibold truncate text-[#5b6b79]">{card.label}</div>
              </div>
            </button>
          );
        })}
      </div>

      <Card>
        <CardHeader
          title="Riwayat Kejadian Sistem"
          subtitle={`Menampilkan ${logs.length} aktivitas terbaru`}
          action={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial min-w-[140px]">
                <Search className="h-3.5 w-3.5 text-[#8996a4] absolute left-2.5 top-2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadLogs(level, source, deviceId, search)}
                  placeholder="Cari kejadian / pelaku / TV..."
                  className={`${filterInputClass} w-full sm:w-48 pl-8`}
                />
              </div>
              <select
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  loadLogs(level, e.target.value, deviceId, search);
                }}
                className={filterInputClass}
              >
                <option value="ALL">Semua Sumber</option>
                <option value="CMS">CMS (Admin/Operator)</option>
                <option value="TV">TV Kiosk</option>
                <option value="SERVER">Server Sinkronisasi</option>
              </select>
              <select
                value={level}
                onChange={(e) => {
                  setLevel(e.target.value);
                  loadLogs(e.target.value, source, deviceId, search);
                }}
                className={filterInputClass}
              >
                <option value="ALL">Semua Level</option>
                <option value="INFO">INFO</option>
                <option value="WARN">WARNING</option>
                <option value="ERROR">ERROR</option>
              </select>
              <select
                value={deviceId}
                onChange={(e) => {
                  setDeviceId(e.target.value);
                  loadLogs(level, source, e.target.value, search);
                }}
                className={`${filterInputClass} max-w-[155px]`}
              >
                <option value="">Semua Target</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <Button size="sm" onClick={() => loadLogs(level, source, deviceId, search)}>Filter</Button>
            </div>
          }
        />

        <BulkBar
          count={sel.selected.size}
          total={logs.length}
          onSelectAll={sel.selectAllFiltered}
          onClear={sel.clearSelection}
          onDelete={() => handleBulkDelete(sel.selectedIds)}
          deleting={bulkDeleting}
        />

        {/* Mobile Card View (< md) */}
        <div className="md:hidden divide-y divide-[#edf0f5] max-h-[65vh] overflow-y-auto">
          {sel.pageItems.length > 0 && (
            <div className="px-4 py-2 bg-[#f8f9fa] text-xs text-[#5b6b79]">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" className={checkboxClass} checked={sel.allOnPageSelected} onChange={sel.toggleAllOnPage} />
                Pilih semua di halaman ({sel.pageItems.length})
              </label>
            </div>
          )}
          {loading ? (
            <div className="p-6 text-center text-sm text-[#8996a4]">Memuat log...</div>
          ) : logs.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#8996a4]">Belum ada catatan aktivitas.</div>
          ) : (
            sel.pageItems.map((l) => {
              const lvl = LEVEL_META[l.level] || LEVEL_META.INFO;
              const src = SOURCE_META[l.source] || SOURCE_META.TV;
              return (
                <div key={l.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer flex-wrap">
                      <input
                        type="checkbox"
                        className={checkboxClass}
                        checked={sel.selected.has(l.id)}
                        onChange={() => sel.toggleOne(l.id)}
                      />
                      <Badge tone={lvl.tone}>{lvl.label}</Badge>
                      <Badge tone={src.tone}>{src.label}</Badge>
                    </label>
                    <span className="text-[11px] font-mono text-[#6c757d]">
                      {new Date(l.createdAt).toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[#1c232f]">
                    {l.eventLabel || l.eventType}
                  </div>
                  <div className="text-[11px] text-[#5b6b79]">
                    {l.deviceName}{l.actorEmail ? ` • ${l.actorEmail}` : ''}
                  </div>
                  <div className="text-xs text-[#3e4853] break-words leading-relaxed">{l.message}</div>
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
                  <input type="checkbox" className={checkboxClass} checked={sel.allOnPageSelected} onChange={sel.toggleAllOnPage} />
                </th>
                <th className="px-4 py-3">Waktu</th>
                <th className="px-4 py-3">Level &amp; Sumber</th>
                <th className="px-4 py-3">Perangkat / Pelaku</th>
                <th className="px-4 py-3">Keterangan Kejadian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf0f5]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#8996a4]">Memuat log...</td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#8996a4]">Belum ada catatan aktivitas.</td>
                </tr>
              ) : (
                sel.pageItems.map((l) => {
                  const lvl = LEVEL_META[l.level] || LEVEL_META.INFO;
                  const src = SOURCE_META[l.source] || SOURCE_META.TV;
                  return (
                    <tr key={l.id} className={`hover:bg-[#f8f9fc] ${sel.selected.has(l.id) ? 'bg-[#f6f5fe]' : ''}`}>
                      <td className="pl-4 pr-2 py-3">
                        <input type="checkbox" className={checkboxClass} checked={sel.selected.has(l.id)} onChange={() => sel.toggleOne(l.id)} />
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-[#6c757d] whitespace-nowrap">
                        {new Date(l.createdAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <Badge tone={lvl.tone}>{lvl.label}</Badge>
                          <Badge tone={src.tone}>{src.label}</Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-semibold text-[#1c232f]">{l.deviceName}</div>
                        <div className="text-[#8996a4]">{l.actorEmail || l.deviceLocation || '-'}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-semibold text-[#1c232f]">{l.eventLabel || l.eventType}</div>
                        <div className="text-[#3e4853] mt-0.5 break-words leading-relaxed">{l.message}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pager page={sel.page} totalPages={sel.totalPages} total={logs.length} onChange={sel.setPage} />
      </Card>
    </div>
  );
}
