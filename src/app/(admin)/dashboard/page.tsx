'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarClock,
  Flag,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  ListVideo,
  Monitor,
  RefreshCw,
  Sparkles,
  Tv,
  Upload,
} from 'lucide-react';
import { apiFetch, apiJson, ApiClientError } from '@/lib/api-client';
import { useAuthUser } from '@/components/AdminShell';
import { useFeedback } from '@/components/ui/FeedbackProvider';
import { Alert, Badge, Button, Card, CardHeader } from '@/components/ui/primitives';
import type {
  DeviceSummaryDTO,
  GreenSpeedNoticeDTO,
  MediaAssetDTO,
  PlaylistDTO,
  ScheduleDTO,
  ScreenLayoutDTO,
} from '@/types/contracts';

export default function DashboardPage() {
  const { isAdmin } = useAuthUser();
  const { toast } = useFeedback();
  const [devices, setDevices] = useState<DeviceSummaryDTO[]>([]);
  const [layouts, setLayouts] = useState<ScreenLayoutDTO[]>([]);
  const [schedules, setSchedules] = useState<ScheduleDTO[]>([]);
  const [mediaCount, setMediaCount] = useState(0);
  const [playlistCount, setPlaylistCount] = useState(0);
  const [latestGs, setLatestGs] = useState<GreenSpeedNoticeDTO | null>(null);
  const [activeGsCount, setActiveGsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  async function loadDashboard() {
    setLoading(true);
    try {
      const [m, p, s, g, d, l] = await Promise.all([
        apiFetch<{ items: MediaAssetDTO[] }>('/api/v1/media'),
        apiFetch<{ items: PlaylistDTO[] }>('/api/v1/playlists'),
        apiFetch<{ items: ScheduleDTO[] }>('/api/v1/schedules'),
        apiFetch<{ items: GreenSpeedNoticeDTO[] }>('/api/v1/green-speeds'),
        apiFetch<{ items: DeviceSummaryDTO[] }>('/api/v1/devices'),
        apiFetch<{ items: ScreenLayoutDTO[] }>('/api/v1/layouts'),
      ]);
      setMediaCount(m.items.length);
      setPlaylistCount(p.items.length);
      setSchedules(s.items);
      const activeGs = g.items.filter((x) => x.isActive);
      setActiveGsCount(activeGs.length);
      setLatestGs(activeGs[0] || g.items[0] || null);
      setDevices(d.items);
      setLayouts(l.items);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal memuat ringkasan.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSeedDemo() {
    setSeeding(true);
    try {
      const res = await apiJson<{ assetsCount: number; playlistsCount: number; schedulesCount: number }>(
        '/api/v1/dev/seed-demo',
        'POST',
      );
      toast.success(`Data demo siap: ${res.assetsCount} media, ${res.playlistsCount} playlist, & ${res.schedulesCount} jadwal aktif.`);
      await loadDashboard();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal mengisi data demo.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleSyncDevice(id: string) {
    try {
      await apiJson(`/api/v1/devices/${id}/command`, 'POST', { command: 'SYNC_MANIFEST' });
      toast.success('Perintah sinkronisasi langsung dikirim ke TV.');
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : 'Gagal sync.');
    }
  }

  const onlineCount = devices.filter((d) => d.status === 'ONLINE').length;
  const unpairedCount = devices.filter((d) => d.status === 'UNPAIRED').length;
  const offlineCount = devices.filter((d) => d.status === 'OFFLINE' || d.status === 'STALE').length;
  const onlinePct = devices.length > 0 ? Math.round((onlineCount / devices.length) * 100) : 0;
  const totalZones = layouts.reduce((acc, l) => acc + l.zones.length, 0);
  const activeSchedules = schedules.filter((s) => s.isActive);
  const mismatchSchedules = activeSchedules.filter((s) => {
    if (!s.deviceId) return false;
    const dev = devices.find((d) => d.id === s.deviceId);
    return Boolean(dev?.layoutId && dev.layoutId !== s.layoutId);
  });

  const flatStats = isAdmin
    ? [
        { label: 'TV Terdaftar', value: devices.length, icon: Monitor, href: '/devices', accent: 'text-[#7267ef]' },
        { label: 'Total Media', value: mediaCount, icon: ImageIcon, href: '/media', accent: 'text-[#3ec9d6]' },
        { label: 'Playlists', value: playlistCount, icon: ListVideo, href: '/playlists', accent: 'text-[#17c666]' },
        { label: 'Jadwal Aktif', value: activeSchedules.length, icon: CalendarClock, href: '/schedules', accent: 'text-[#ffa21d]' },
        { label: 'Template Layout', value: layouts.length, icon: LayoutGrid, href: '/layouts', accent: 'text-[#7267ef]' },
        { label: 'Total Zona TV', value: totalZones, icon: Layers, href: '/layouts', accent: 'text-[#3ec9d6]' },
      ]
    : [
        { label: 'TV Terdaftar', value: devices.length, icon: Monitor, href: '/devices', accent: 'text-[#7267ef]' },
        { label: 'Total Media', value: mediaCount, icon: ImageIcon, href: '/media', accent: 'text-[#3ec9d6]' },
        { label: 'Playlists', value: playlistCount, icon: ListVideo, href: '/playlists', accent: 'text-[#17c666]' },
        { label: 'Jadwal Aktif', value: activeSchedules.length, icon: CalendarClock, href: '/schedules', accent: 'text-[#ffa21d]' },
      ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1c232f]">Ringkasan Operasional</h1>
          <p className="text-sm text-[#6c757d]">Pantau status TV Kiosk, jadwal aktif, dan Info Bar &amp; Green Speed secara langsung.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/kiosk"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbe0e5] bg-white px-3 py-2 text-xs font-semibold text-[#1c232f] hover:bg-[#f8f9fa]"
          >
            <Tv className="h-4 w-4 text-[#7267ef]" />
            Buka Preview TV
          </Link>
          <Button onClick={loadDashboard} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </Button>
          {isAdmin && (
            <Button variant="primary" onClick={handleSeedDemo} disabled={seeding}>
              <Sparkles className="h-4 w-4" />
              {seeding ? 'Mengisi...' : 'Isi Data Demo'}
            </Button>
          )}
        </div>
      </div>

      {/* Proactive Operational Alerts */}
      {!loading && (offlineCount > 0 || mismatchSchedules.length > 0 || activeGsCount === 0) && (
        <div className="space-y-2">
          {offlineCount > 0 && (
            <Alert tone="danger">
              <strong>{offlineCount} TV sedang Offline/Stale.</strong> Cek koneksi jaringan atau aplikasi Kiosk di menu{' '}
              <Link href="/devices" className="underline font-semibold">Perangkat TV</Link>.
            </Alert>
          )}
          {mismatchSchedules.length > 0 && (
            <Alert tone="warning">
              <strong>{mismatchSchedules.length} jadwal aktif tidak cocok dengan layout TV saat ini (Salah Layout).</strong> Periksa di{' '}
              <Link href="/schedules" className="underline font-semibold">Jadwal Tayang</Link>.
            </Alert>
          )}
          {activeGsCount === 0 && (
            <Alert tone="info">
              Belum ada <strong>Green Speed</strong> aktif hari ini. Isi di{' '}
              <Link href="/green-speed" className="underline font-semibold">Info Bar &amp; Green Speed</Link> jika ingin ditampilkan di TV.
            </Alert>
          )}
        </div>
      )}

      {!isAdmin && (
        <Alert tone="warning">
          <strong>Mode Operator Aktif:</strong> Kamu dapat mengunggah media, menyusun playlist, mengatur jadwal &amp; Info Bar/Green Speed, serta memasang layout TV. Aksi berisiko tinggi (hapus permanen, unpair TV, edit struktur layout) dikunci khusus <strong>ADMIN</strong>.
        </Alert>
      )}

      {/* DashboardKit 2-Column Executive Layout */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LEFT COLUMN: Flat Metric Grid + 2 Support Highlight Cards */}
        <div className="xl:col-span-6 space-y-6">
          {/* Iconic DashboardKit Flat Stat Card */}
          <Card className="overflow-hidden">
            <div className={`grid grid-cols-2 ${isAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} divide-x divide-y divide-[#edf0f5]`}>
              {flatStats.map((st) => {
                const Icon = st.icon;
                return (
                  <Link
                    key={st.label}
                    href={st.href}
                    className="p-5 flex items-center gap-3.5 hover:bg-[#f8f9fc] transition group"
                  >
                    <div className={`shrink-0 ${st.accent}`}>
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xl font-bold text-[#1c232f] leading-tight">
                        {loading ? '—' : st.value}
                      </div>
                      <div className="text-xs font-medium text-[#6c757d] truncate group-hover:text-[#7267ef]">
                        {st.label}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>

          {/* Two Support Bar Cards (DashboardKit signature colored footers) */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Support Card 1: Kiosk Online Rate */}
            <Card className="overflow-hidden flex flex-col justify-between">
              <div className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-3xl font-bold text-[#1c232f]">{onlinePct}%</div>
                    <div className="text-xs font-semibold text-[#7267ef] mt-1">Ketersediaan TV Kiosk</div>
                  </div>
                  <span className="rounded-lg bg-[#f0effd] p-2 text-[#7267ef]">
                    <Tv className="h-5 w-5" />
                  </span>
                </div>
                <p className="mt-3 text-xs text-[#6c757d] leading-relaxed">
                  Persentase perangkat TV yang sedang terhubung dan aktif mengirim heartbeat.
                </p>
                <div className="mt-4 h-2 w-full rounded-full bg-[#edf0f5] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#7267ef] transition-all"
                    style={{ width: `${onlinePct}%` }}
                  />
                </div>
              </div>
              <div className="bg-[#7267ef] text-white px-5 py-3.5 grid grid-cols-3 text-center">
                <div>
                  <div className="text-base font-bold">{onlineCount}</div>
                  <div className="text-[11px] text-white/80">Online</div>
                </div>
                <div className="border-x border-white/20">
                  <div className="text-base font-bold">{unpairedCount}</div>
                  <div className="text-[11px] text-white/80">Unpaired</div>
                </div>
                <div>
                  <div className="text-base font-bold">{offlineCount}</div>
                  <div className="text-[11px] text-white/80">Offline</div>
                </div>
              </div>
            </Card>

            {/* Support Card 2: Green Speed Golf Live */}
            <Card className="overflow-hidden flex flex-col justify-between">
              <div className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-2xl font-bold text-[#1c232f]">
                      {latestGs ? latestGs.speedText : 'Belum Diisi'}
                    </div>
                    <div className="text-xs font-semibold text-[#17c666] mt-1">
                      {latestGs ? latestGs.title : 'Green Speed Golf'}
                    </div>
                  </div>
                  <span className="rounded-lg bg-[#e7f9ef] p-2 text-[#17c666]">
                    <Flag className="h-5 w-5" />
                  </span>
                </div>
                <p className="mt-3 text-xs text-[#6c757d] leading-relaxed">
                  {latestGs?.notes || 'Belum ada catatan lapangan. Klik tombol di bawah untuk menginput Green Speed.'}
                </p>
              </div>
              <div className="bg-[#17c666] text-white px-5 py-3.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold">
                    {latestGs ? `${latestGs.startTime} – ${latestGs.endTime}` : 'Jadwal Kosong'}
                  </div>
                  <div className="text-[11px] text-white/85">Jam tampil otomatis di TV</div>
                </div>
                <Link
                  href="/green-speed"
                  className="rounded-md bg-white/20 hover:bg-white/30 px-2.5 py-1.5 font-semibold text-white transition"
                >
                  Update
                </Link>
              </div>
            </Card>
          </div>
        </div>

        {/* RIGHT COLUMN: TV Fleet Table + Quick Workflow Links */}
        <div className="xl:col-span-6 space-y-6">
          <Card>
            <CardHeader
              title="Armada TV Kiosk"
              subtitle="Status perangkat real-time & layout aktif"
              action={
                <Link href="/devices" className="text-xs font-semibold text-[#7267ef] hover:underline inline-flex items-center gap-1">
                  Kelola Semua <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            {/* Mobile Fleet Cards (< sm) */}
            <div className="sm:hidden divide-y divide-[#edf0f5]">
              {devices.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#8996a4]">
                  Belum ada TV terpasang. Buka menu <strong>Perangkat TV</strong> untuk Pairing 6 Digit.
                </div>
              ) : (
                devices.slice(0, 5).map((d) => {
                  const devSchedules = activeSchedules.filter((s) => s.deviceId === d.id || s.deviceId === null).length;
                  return (
                  <div key={d.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#1c232f] truncate">{d.name}</div>
                      <div className="text-xs text-[#6c757d] truncate">
                        {d.layoutName || d.layoutMode} • {devSchedules} jadwal aktif
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge tone={d.status === 'ONLINE' ? 'success' : d.status === 'UNPAIRED' ? 'warning' : 'danger'}>
                          {d.status}
                        </Badge>
                        {d.tickerEnabled && <Badge tone="info">Running Text ON</Badge>}
                      </div>
                    </div>
                    <Button size="sm" onClick={() => handleSyncDevice(d.id)}>Sync</Button>
                  </div>
                  );
                })
              )}
            </div>

            {/* Desktop Fleet Table (sm+) */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f8f9fa] text-[11px] font-bold uppercase tracking-wider text-[#5b6b79]">
                  <tr>
                    <th className="px-5 py-3">Perangkat</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Layout</th>
                    <th className="px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf0f5]">
                  {devices.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-10 text-center text-sm text-[#8996a4]">
                        Belum ada TV terpasang. Buka menu <strong>Perangkat TV</strong> untuk Pairing 6 Digit.
                      </td>
                    </tr>
                  ) : (
                    devices.slice(0, 5).map((d) => {
                      const devSchedules = activeSchedules.filter((s) => s.deviceId === d.id || s.deviceId === null).length;
                      return (
                      <tr key={d.id} className="hover:bg-[#f8f9fc]">
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-[#1c232f]">{d.name}</div>
                          <div className="text-xs text-[#8996a4]">{d.location || 'Tanpa lokasi'}</div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap gap-1">
                            <Badge tone={d.status === 'ONLINE' ? 'success' : d.status === 'UNPAIRED' ? 'warning' : 'danger'}>
                              {d.status}
                            </Badge>
                            {d.tickerEnabled && <Badge tone="info">Ticker ON</Badge>}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          <div className="font-medium text-[#3e4853]">{d.layoutName || d.layoutMode}</div>
                          <div className="text-[#8996a4]">
                            {d.canvasWidth}×{d.canvasHeight} • {devSchedules} jadwal aktif
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Button size="sm" onClick={() => handleSyncDevice(d.id)}>
                            Sync
                          </Button>
                        </td>
                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Quick Actions: 2x2 Touch Grid on mobile, list on desktop */}
          <Card>
            <CardHeader title="Aksi Cepat Harian" subtitle="Alur kerja paling sering digunakan staf" />
            <div className="grid grid-cols-2 sm:grid-cols-1 divide-x sm:divide-x-0 divide-y divide-[#edf0f5]">
              {[
                {
                  href: '/media',
                  title: 'Upload & Tayangkan',
                  desc: 'Unggah foto/video baru, crop/resize, lalu tayangkan 1-klik.',
                  icon: Upload,
                  iconBg: 'bg-[#f0effd] text-[#7267ef]',
                },
                {
                  href: '/green-speed',
                  title: 'Info Bar & Green Speed',
                  desc: 'Update Green Speed hari ini, Running Text promo, & Jam Live.',
                  icon: Flag,
                  iconBg: 'bg-[#e7f9ef] text-[#17c666]',
                },
                {
                  href: '/schedules',
                  title: 'Antrian Jadwal Zona',
                  desc: 'Atur urutan tayang #1 → #2 → #3 per zona layar TV.',
                  icon: CalendarClock,
                  iconBg: 'bg-[#fff4e5] text-[#d97706]',
                },
                ...(isAdmin
                  ? [
                      {
                        href: '/layouts',
                        title: 'Layout Studio Visual',
                        desc: 'Atur ukuran TV dan bagi zona secara visual tanpa hitung piksel.',
                        icon: LayoutGrid,
                        iconBg: 'bg-[#e8f9fb] text-[#148794]',
                      },
                    ]
                  : [
                      {
                        href: '/devices',
                        title: 'Perangkat & Pairing TV',
                        desc: 'Hubungkan TV baru atau ganti layout aktif perangkat.',
                        icon: Monitor,
                        iconBg: 'bg-[#e8f9fb] text-[#148794]',
                      },
                    ]),
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 p-4 sm:px-5 sm:py-3.5 hover:bg-[#f8f9fc] transition group"
                  >
                    <div className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 ${item.iconBg}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[#1c232f] group-hover:text-[#7267ef]">
                        {item.title}
                      </div>
                      <div className="text-[11px] sm:text-xs text-[#6c757d] line-clamp-2 sm:truncate">{item.desc}</div>
                    </div>
                    <ArrowRight className="hidden sm:block h-4 w-4 text-[#bec8d0] group-hover:text-[#7267ef] shrink-0" />
                  </Link>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
