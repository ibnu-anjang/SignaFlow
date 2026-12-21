'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  CalendarClock,
  ChevronRight,
  Flag,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutGrid,
  ListVideo,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Shield,
  Tv,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, apiJson } from '@/lib/api-client';
import { FeedbackProvider } from '@/components/ui/FeedbackProvider';
import type { AuthUserDTO } from '@/types/contracts';

const AuthContext = createContext<{
  user: AuthUserDTO | null;
  isAdmin: boolean;
  refreshUser: () => Promise<void>;
}>({
  user: null,
  isAdmin: false,
  refreshUser: async () => {},
});

export function useAuthUser() {
  return useContext(AuthContext);
}

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/media': 'Media & Upload',
  '/playlists': 'Playlists',
  '/schedules': 'Jadwal Tayang',
  '/green-speed': 'Info Bar & Green Speed',
  '/devices': 'Perangkat TV',
  '/layouts': 'Layout Studio',
  '/logs': 'Log & Diagnostik',
  '/users': 'Kelola Pengguna',
};

const MOBILE_BOTTOM_NAV = [
  { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { href: '/media', label: 'Media', icon: ImageIcon },
  { href: '/schedules', label: 'Jadwal', icon: CalendarClock },
  { href: '/green-speed', label: 'Info Bar', icon: Flag },
  { href: '/devices', label: 'TV', icon: Monitor },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUserDTO | null>(null);
  const [checking, setChecking] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  async function refreshUser() {
    try {
      const data = await apiFetch<{ user: AuthUserDTO }>('/api/v1/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
      router.replace('/login');
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    refreshUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogout() {
    try {
      await apiJson('/api/v1/auth/logout', 'POST');
    } catch {}
    router.replace('/login');
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f0f2f8] text-[#6c757d] text-sm">
        Memuat sesi SignaFlow...
      </div>
    );
  }

  if (!user) return null;

  const isAdmin = user.role === 'ADMIN';
  const pageTitle = ROUTE_TITLES[pathname] || 'Dashboard';

  const navGroups = [
    {
      caption: 'NAVIGASI',
      items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, adminOnly: false }],
    },
    {
      caption: 'OPERASIONAL HARIAN',
      items: [
        { href: '/media', label: 'Media & Upload', icon: ImageIcon, adminOnly: false },
        { href: '/playlists', label: 'Playlists', icon: ListVideo, adminOnly: false },
        { href: '/schedules', label: 'Jadwal Tayang', icon: CalendarClock, adminOnly: false },
        { href: '/green-speed', label: 'Info Bar & Green Speed', icon: Flag, adminOnly: false },
        { href: '/devices', label: 'Perangkat TV', icon: Monitor, adminOnly: false },
      ],
    },
    {
      caption: isAdmin ? 'ADMINISTRASI (KHUSUS ADMIN)' : 'TEMPLATE LAYAR (LIHAT)',
      items: [
        {
          href: '/layouts',
          label: isAdmin ? 'Layout Studio (Edit)' : 'Template Layout TV',
          icon: LayoutGrid,
          adminOnly: !isAdmin,
        },
        ...(isAdmin
          ? [
              { href: '/logs', label: 'Log & Diagnostik TV', icon: Activity, adminOnly: false },
              { href: '/users', label: 'Kelola Pengguna', icon: Users, adminOnly: false },
            ]
          : []),
      ],
    },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#1c232f] text-[#ced4dc]">
      {/* Brand Block */}
      <div className="h-[64px] lg:h-[70px] px-5 bg-[#161c25] flex items-center justify-between shrink-0">
        <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/signaflow-logo.png"
            alt="SignaFlow"
            className="h-9 w-9 rounded-lg object-cover shrink-0 shadow-sm"
          />
          <div>
            <div className="text-[16px] font-bold tracking-tight text-white leading-none">SignaFlow</div>
            <div className="text-[11px] text-[#8996a4] mt-1">
              {isAdmin ? 'Administrator Panel' : 'Operator Panel'}
            </div>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-2 text-[#8996a4] hover:text-white cursor-pointer"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Role Indicator Card in Sidebar */}
      <div className="px-4 pt-4">
        <div
          className={`rounded-lg px-3 py-2.5 border text-xs ${
            isAdmin
              ? 'bg-[#7267ef]/15 border-[#7267ef]/35 text-[#d7d3fb]'
              : 'bg-[#ffa21d]/15 border-[#ffa21d]/35 text-[#ffe0b2]'
          }`}
        >
          <div className="flex items-center gap-1.5 font-bold">
            {isAdmin ? <Shield className="h-3.5 w-3.5 text-[#a79ff7]" /> : <UserCheck className="h-3.5 w-3.5 text-[#ffa21d]" />}
            <span>{isAdmin ? 'ADMIN — Akses Penuh' : 'OPERATOR — Operasional'}</span>
          </div>
          <div className="text-[11px] opacity-85 mt-0.5 leading-snug">
            {isAdmin
              ? 'Bebas hapus data, unpair TV, & kelola struktur layout.'
              : 'Upload, jadwal, Green Speed & pair TV. Hapus permanen dikunci.'}
          </div>
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.caption}>
            <div className="px-3 mb-2 text-[10.5px] font-bold tracking-wider uppercase text-[#7267ef]">
              {group.caption}
            </div>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(item.href + '/');
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`group flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-[13.5px] font-medium transition ${
                      active
                        ? 'bg-[#7267ef] text-white shadow-sm'
                        : 'text-[#b5bdca] hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`h-[18px] w-[18px] shrink-0 ${
                          active ? 'text-white' : 'text-[#778290] group-hover:text-white'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.adminOnly && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#ffe0b2]">
                        <Lock className="h-2.5 w-2.5" />
                        View
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Sidebar Bottom Quick Kiosk Link */}
      <div className="p-4 border-t border-white/10 space-y-2">
        <a
          href="/kiosk"
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-2 rounded-lg bg-white/5 border border-white/10 px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition"
        >
          <Tv className="h-4 w-4 text-[#17c666]" />
          Buka Web Kiosk Player
        </a>
        <button
          onClick={handleLogout}
          className="lg:hidden w-full flex items-center justify-center gap-2 rounded-lg bg-[#ea4d4d]/15 border border-[#ea4d4d]/30 px-3 py-2 text-xs font-semibold text-[#fca5a5]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Keluar ({user.role})
        </button>
      </div>
    </div>
  );

  return (
    <AuthContext.Provider value={{ user, isAdmin, refreshUser }}>
      <FeedbackProvider>
      {/* overflow-x-clip (bukan hidden) + fixed desktop sidebar agar menu kiri tidak pernah ikut tergulung */}
      <div className="min-h-screen flex bg-[#f0f2f8] overflow-x-clip">
        {/* Fixed Desktop Sidebar */}
        <aside className="hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 lg:w-[264px] lg:z-40">
          {sidebarContent}
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-[#131920]/60" onClick={() => setMobileOpen(false)} />
            <div className="relative z-10 w-[280px] max-w-[85vw] h-full">{sidebarContent}</div>
          </div>
        )}

        {/* Right Content Area */}
        <div className="flex-1 flex flex-col min-w-0 lg:pl-[264px]">
          {/* Top Header Bar */}
          <header className="sticky top-0 z-30 h-[60px] lg:h-[70px] bg-white dk-header-shadow px-4 lg:px-7 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-[#dbe0e5] text-[#3e4853] hover:bg-[#f8f9fa] cursor-pointer"
                aria-label="Buka menu navigasi"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="lg:hidden font-bold text-[#1c232f] text-sm truncate">{pageTitle}</div>
              <div className="hidden lg:flex items-center gap-2 text-xs text-[#6c757d]">
                <span className="inline-block h-2 w-2 rounded-full bg-[#17c666]" />
                <span>Server Aktif</span>
                <span className="text-[#dbe0e5]">|</span>
                <a href="/simulasi.html" target="_blank" rel="noreferrer" className="text-[#7267ef] font-medium hover:underline">
                  Simulasi Cerita
                </a>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold border ${
                  isAdmin
                    ? 'bg-[#f0effd] text-[#5b4ee6] border-[#d7d3fb]'
                    : 'bg-[#fff5e6] text-[#c27400] border-[#ffe0b2]'
                }`}
              >
                {isAdmin ? <Shield className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
                {user.role}
              </span>
              <div className="text-right hidden md:block">
                <div className="text-sm font-semibold text-[#1c232f] leading-tight">{user.fullName}</div>
                <div className="text-[11px] text-[#6c757d]">{user.email}</div>
              </div>
              <button
                onClick={handleLogout}
                title="Keluar"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#dbe0e5] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#5b6b79] hover:border-[#ea4d4d] hover:text-[#ea4d4d] transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </header>

          {/* Desktop Breadcrumb Strip */}
          <div className="hidden lg:flex bg-white border-t border-[#edf0f5] border-b border-[#e5e9f2] px-7 py-2.5 items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-[#6c757d]">
              <Link href="/dashboard" className="hover:text-[#7267ef] inline-flex items-center gap-1">
                <Home className="h-3.5 w-3.5" />
                <span>Home</span>
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-[#bec8d0]" />
              <span className="font-semibold text-[#1c232f]">{pageTitle}</span>
            </div>
          </div>

          {/* Main Content (use explicit px/pt so sm: never overrides pb-28 bottom nav clearance!) */}
          <main className="flex-1 px-3.5 pt-3.5 sm:px-5 sm:pt-5 lg:px-7 lg:pt-7 pb-28 lg:pb-10 max-w-[1400px] w-full mx-auto min-w-0">
            {children}
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-white border-t border-[#e5e9f2] shadow-[0_-2px_12px_rgba(28,35,47,0.06)] grid grid-cols-5"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {MOBILE_BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-semibold transition ${
                  active ? 'text-[#7267ef]' : 'text-[#6c757d]'
                }`}
              >
                <Icon className={`h-5 w-5 mb-0.5 ${active ? 'text-[#7267ef]' : 'text-[#8996a4]'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
      </FeedbackProvider>
    </AuthContext.Provider>
  );
}
